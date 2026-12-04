// An in-process fake of the GitHub REST endpoints the sync uses, for tests.
// It checks auth like GitHub does: /app/* needs a JWT signed with the App's key,
// everything else needs an installation token for the right installation.
// No network: pass `fake.fetch` as the client's fetch.
import { createHash, createVerify, generateKeyPairSync } from "node:crypto";

export interface FakeRepo {
  name: string;
  description: string;
  defaultBranch: string;
  files: Record<string, string>;
}

export interface FakeInstallation {
  id: number;
  account: { id: number; login: string; type?: string };
  repos: FakeRepo[];
}

/** A workflow run in GitHub's API shape (only the fields the sync reads). */
export interface FakeRun {
  id: number;
  name: string;
  path: string;
  run_number: number;
  status: string;
  conclusion: string | null;
  event: string;
  head_branch: string;
  head_sha: string;
  html_url: string;
  updated_at: string;
}

export interface FakeRequest {
  method: string;
  path: string;
  status: number;
  auth: "app" | "installation" | "none";
}

export const FAKE_BASE_URL = "https://github.fake";

/** A throwaway RSA key pair, generated per test run (never stored). */
export function testKeyPair(): { privateKey: string; publicKey: string } {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  return {
    privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    publicKey: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
}

const sha1 = (s: string) => createHash("sha1").update(s).digest("hex");
/** Git's blob id: sha1("blob <bytes>\0<content>"). */
export const blobSha = (content: string) => sha1(`blob ${Buffer.byteLength(content)}\0${content}`);

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

export class FakeGitHub {
  readonly requests: FakeRequest[] = [];
  /** Repos whose tree request answers 500. */
  readonly failTrees = new Set<string>();
  /** The next N requests answer 403 with x-ratelimit-remaining: 0. */
  rateLimitNext = 0;
  /** Epoch seconds sent as x-ratelimit-reset. */
  rateLimitReset = 0;
  /** Page size for /installation/repositories (to exercise pagination). */
  pageSize = 100;
  /** Repos (or "*" for all) whose Actions endpoints answer 403, as without Actions: Read. */
  readonly forbidActions = new Set<string>();
  /** Repos whose Actions endpoints answer 500. */
  readonly failActions = new Set<string>();

  private readonly runs = new Map<string, FakeRun[]>();
  private runCount = 0;

  private readonly tokens = new Map<string, number>();
  private tokenCount = 0;

  constructor(
    private readonly opts: {
      appId: string;
      publicKey: string;
      installations: FakeInstallation[];
      now?: () => number;
    },
  ) {}

  private get now(): number {
    return (this.opts.now ?? Date.now)();
  }

  /** Change (or delete, with null) a file, as a push would. */
  setFile(repoName: string, path: string, content: string | null): void {
    const repo = this.opts.installations.flatMap((i) => i.repos).find((r) => r.name === repoName);
    if (!repo) throw new Error(`fake: no repo ${repoName}`);
    if (content === null) delete repo.files[path];
    else repo.files[path] = content;
  }

  /** Record a workflow run (newest last); defaults to a successful push run on the default branch. */
  addRun(repoName: string, run: Partial<FakeRun> & { path: string }): FakeRun {
    const repo = this.opts.installations.flatMap((i) => i.repos).find((r) => r.name === repoName);
    if (!repo) throw new Error(`fake: no repo ${repoName}`);
    const list = this.runs.get(repoName) ?? [];
    const id = 9_000_000_000 + ++this.runCount;
    const full: FakeRun = {
      id,
      name: run.path.split("/").pop() ?? run.path,
      run_number: list.filter((r) => r.path === run.path).length + 1,
      status: "completed",
      conclusion: "success",
      event: "push",
      head_branch: repo.defaultBranch,
      head_sha: sha1(`run ${id}`),
      html_url: `https://github.com/${repoName}/actions/runs/${id}`,
      updated_at: new Date(Date.UTC(2026, 11, 1, 0, this.runCount)).toISOString(),
      ...run,
    };
    list.push(full);
    this.runs.set(repoName, list);
    return full;
  }

  /** Take a repo away from its installation (e.g. the App's access was narrowed). */
  removeRepo(repoName: string): void {
    for (const inst of this.opts.installations) {
      inst.repos = inst.repos.filter((r) => r.name !== repoName);
    }
  }

  /** Requests whose path starts with `prefix` (query string included). */
  requestsTo(prefix: string): FakeRequest[] {
    return this.requests.filter((r) => r.path.startsWith(prefix));
  }

  readonly fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const req = input instanceof Request ? input : new Request(input, init);
    const url = new URL(req.url);
    const record: FakeRequest = {
      method: req.method,
      path: url.pathname + url.search,
      status: 0,
      auth: "none",
    };
    this.requests.push(record);
    const res = this.handle(req, url, record);
    record.status = res.status;
    return res;
  };

  private handle(req: Request, url: URL, record: FakeRequest): Response {
    if (url.origin !== FAKE_BASE_URL) return json({ message: "wrong host" }, 400);
    if (this.rateLimitNext > 0) {
      this.rateLimitNext--;
      return json({ message: "API rate limit exceeded" }, 403, {
        "x-ratelimit-remaining": "0",
        "x-ratelimit-reset": String(this.rateLimitReset),
      });
    }
    const auth = req.headers.get("authorization") ?? "";
    const bearer = /^(?:Bearer|token) (.+)$/.exec(auth)?.[1] ?? "";
    const path = url.pathname;

    if (path.startsWith("/app/")) {
      if (!this.validJwt(bearer))
        return json({ message: "A JSON web token could not be decoded" }, 401);
      record.auth = "app";
      if (path === "/app/installations")
        return json(this.opts.installations.map((i) => this.installationJson(i)));
      const m = /^\/app\/installations\/(\d+)(\/access_tokens)?$/.exec(path);
      const inst = m && this.opts.installations.find((i) => String(i.id) === m[1]);
      if (!inst) return json({ message: "Not Found" }, 404);
      if (!m[2]) return json(this.installationJson(inst));
      if (req.method !== "POST") return json({ message: "Not Found" }, 404);
      const token = `ghs_fake${++this.tokenCount}`;
      this.tokens.set(token, inst.id);
      return json({ token, expires_at: new Date(this.now + 60 * 60_000).toISOString() }, 201);
    }

    const installationId = this.tokens.get(bearer);
    const inst = this.opts.installations.find((i) => i.id === installationId);
    if (!inst) return json({ message: "Bad credentials" }, 401);
    record.auth = "installation";

    if (path === "/installation/repositories") {
      const page = Number(url.searchParams.get("page") ?? "1");
      const all = inst.repos;
      const slice = all.slice((page - 1) * this.pageSize, page * this.pageSize);
      const headers: Record<string, string> = {};
      if (page * this.pageSize < all.length) {
        headers.link = `<${FAKE_BASE_URL}/installation/repositories?per_page=${this.pageSize}&page=${page + 1}>; rel="next"`;
      }
      return json(
        {
          total_count: all.length,
          repositories: slice.map((r) => ({
            name: r.name,
            full_name: `${inst.account.login}/${r.name}`,
            owner: { login: inst.account.login },
            description: r.description || null,
            default_branch: r.defaultBranch,
            archived: false,
          })),
        },
        200,
        headers,
      );
    }

    const runsMatch = /^\/repos\/([^/]+)\/([^/]+)\/actions\/runs$/.exec(path);
    if (runsMatch) {
      const repo =
        runsMatch[1] === inst.account.login
          ? inst.repos.find((r) => r.name === decodeURIComponent(runsMatch[2] ?? ""))
          : undefined;
      if (!repo) return json({ message: "Not Found" }, 404);
      if (this.forbidActions.has("*") || this.forbidActions.has(repo.name))
        return json({ message: "Resource not accessible by integration" }, 403);
      if (this.failActions.has(repo.name)) return json({ message: "Server Error" }, 500);
      const branch = url.searchParams.get("branch");
      const perPage = Number(url.searchParams.get("per_page") ?? "30");
      const runs = (this.runs.get(repo.name) ?? [])
        .filter((r) => !branch || r.head_branch === branch)
        .reverse()
        .slice(0, perPage);
      const body = { total_count: runs.length, workflow_runs: runs };
      const etag = `"${sha1(JSON.stringify(body))}"`;
      if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304 });
      return json(body, 200, { etag });
    }

    const m = /^\/repos\/([^/]+)\/([^/]+)\/git\/(trees|blobs)\/(.+)$/.exec(path);
    const repo =
      m && m[1] === inst.account.login
        ? inst.repos.find((r) => r.name === decodeURIComponent(m[2] ?? ""))
        : undefined;
    if (!m || !repo) return json({ message: "Not Found" }, 404);

    const entries = Object.entries(repo.files)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([p, content]) => ({ path: p, content, sha: blobSha(content) }));

    if (m[3] === "trees") {
      if (this.failTrees.has(repo.name)) return json({ message: "Server Error" }, 500);
      if (decodeURIComponent(m[4] ?? "") !== repo.defaultBranch)
        return json({ message: "Not Found" }, 404);
      if (entries.length === 0) return json({ message: "Git Repository is empty." }, 409);
      const treeSha = sha1(entries.map((e) => `${e.path}:${e.sha}`).join("\n"));
      const etag = `"${treeSha}"`;
      if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304 });
      return json(
        {
          sha: treeSha,
          truncated: false,
          tree: entries.map((e) => ({
            path: e.path,
            type: "blob",
            sha: e.sha,
            size: Buffer.byteLength(e.content),
          })),
        },
        200,
        { etag },
      );
    }
    const blob = entries.find((e) => e.sha === m[4]);
    if (!blob) return json({ message: "Not Found" }, 404);
    return json({
      sha: blob.sha,
      size: Buffer.byteLength(blob.content),
      encoding: "base64",
      content: Buffer.from(blob.content).toString("base64"),
    });
  }

  private installationJson(i: FakeInstallation) {
    return {
      id: i.id,
      account: { id: i.account.id, login: i.account.login, type: i.account.type ?? "Organization" },
    };
  }

  private validJwt(token: string): boolean {
    const [header, payload, signature] = token.split(".");
    if (!header || !payload || !signature) return false;
    const ok = createVerify("RSA-SHA256")
      .update(`${header}.${payload}`)
      .verify(this.opts.publicKey, Buffer.from(signature, "base64url"));
    if (!ok) return false;
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString()) as {
      iss?: unknown;
      exp?: unknown;
    };
    return (
      claims.iss === this.opts.appId &&
      typeof claims.exp === "number" &&
      claims.exp * 1000 > this.now
    );
  }
}
