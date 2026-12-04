// GitHub REST client for the sync worker. Every repo request uses an
// installation token (never a personal token). Handles rate limits
// (waits until x-ratelimit-reset / retry-after) and conditional requests (ETags).
import { createAppJwt } from "./app-jwt";

export const GITHUB_API = "https://api.github.com";
const API_VERSION = "2022-11-28";
const TIMEOUT_MS = 30_000;
const MAX_PAGES = 50;
const MAX_ATTEMPTS = 4;
/** Longer than this and we give up instead of sleeping (the next poll retries). */
const MAX_RATE_LIMIT_WAIT_MS = 60 * 60 * 1000;

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "GitHubError";
  }
}

export interface GitHubAppOptions {
  appId: string;
  privateKey: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  /** Injectable for tests. */
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export interface Installation {
  id: string;
  account: { id: string; login: string; type: string };
}

export interface RepoInfo {
  name: string;
  owner: string;
  description: string;
  defaultBranch: string;
}

export interface TreeEntry {
  path: string;
  sha: string;
  size: number;
}

export type TreeResult =
  | { notModified: true }
  | {
      notModified: false;
      etag: string | null;
      /** null for an empty repo. */
      sha: string | null;
      truncated: boolean;
      entries: TreeEntry[];
    };

/** A GitHub Actions run, as the sync keeps it (spec 05). */
export interface WorkflowRun {
  id: string;
  /** The workflow's name as GitHub shows it. */
  name: string;
  /** Workflow file, e.g. ".github/workflows/ci.yml" (any "@ref" suffix cut off). */
  path: string;
  runNumber: number;
  /** queued | in_progress | completed | ... */
  status: string;
  /** success | failure | cancelled | ...; null until completed. */
  conclusion: string | null;
  event: string;
  headSha: string;
  /** The run's page; null unless it is an https:// URL. */
  url: string | null;
  /** ISO timestamp. */
  updatedAt: string;
}

export type WorkflowRunsResult =
  { notModified: true } | { notModified: false; etag: string | null; runs: WorkflowRun[] };

/** Only https links are ever rendered, so a javascript: URL can't reach the page. */
function httpsUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

function toWorkflowRun(r: Record<string, unknown>): WorkflowRun | null {
  const updated = Date.parse(str(r.updated_at));
  // A run without these can't be shown truthfully, so it's dropped rather than guessed.
  if (
    typeof r.id !== "number" ||
    typeof r.path !== "string" ||
    typeof r.run_number !== "number" ||
    typeof r.status !== "string" ||
    !Number.isFinite(updated)
  )
    return null;
  return {
    id: String(r.id),
    name: str(r.name) || r.path,
    path: r.path.split("@")[0] ?? r.path,
    runNumber: r.run_number,
    status: r.status,
    conclusion: typeof r.conclusion === "string" ? r.conclusion : null,
    event: str(r.event),
    headSha: str(r.head_sha),
    url: httpsUrl(r.html_url),
    updatedAt: new Date(updated).toISOString(),
  };
}

type Auth = { kind: "app" } | { kind: "installation"; installationId: string };

interface RequestOptions {
  method?: string;
  auth: Auth;
  etag?: string | null;
  /** Non-2xx statuses the caller handles itself (e.g. 409 for an empty repo). */
  allow?: number[];
}

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** How long to wait before retrying a rate-limited response, or null if it isn't one. */
export function rateLimitWaitMs(res: Response, nowMs: number): number | null {
  if (res.status !== 403 && res.status !== 429) return null;
  const retryAfter = Number(res.headers.get("retry-after"));
  if (res.headers.has("retry-after") && Number.isFinite(retryAfter))
    return Math.max(0, retryAfter) * 1000;
  if (res.headers.get("x-ratelimit-remaining") === "0") {
    const reset = Number(res.headers.get("x-ratelimit-reset"));
    if (Number.isFinite(reset)) return Math.max(0, reset * 1000 - nowMs) + 1000;
  }
  return res.status === 429 ? 60_000 : null;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function toInstallation(raw: unknown): Installation {
  const { id, account } = (raw ?? {}) as { id?: unknown; account?: Record<string, unknown> };
  if (
    typeof id !== "number" ||
    typeof account?.id !== "number" ||
    typeof account.login !== "string"
  )
    throw new GitHubError("GitHub returned an installation without an id or account", 502);
  return {
    id: String(id),
    account: { id: String(account.id), login: account.login, type: str(account.type) },
  };
}

export class GitHubApp {
  readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly tokens = new Map<string, { token: string; expiresAt: number }>();

  constructor(private readonly options: GitHubAppOptions) {
    this.baseUrl = (options.baseUrl ?? GITHUB_API).replace(/\/+$/, "");
    this.fetchImpl = options.fetch ?? fetch;
    this.sleep = options.sleep ?? realSleep;
    this.now = options.now ?? Date.now;
  }

  async listInstallations(): Promise<Installation[]> {
    const pages = await this.paginate("/app/installations?per_page=100", { kind: "app" });
    return pages.flatMap((body) => (Array.isArray(body) ? body.map(toInstallation) : []));
  }

  async getInstallation(installationId: string): Promise<Installation> {
    const res = await this.request(`/app/installations/${encodeURIComponent(installationId)}`, {
      auth: { kind: "app" },
    });
    return toInstallation(await this.json(res, "GET installation"));
  }

  /** Repos the installation can read (all pages). */
  async listRepos(installationId: string): Promise<RepoInfo[]> {
    const pages = await this.paginate("/installation/repositories?per_page=100", {
      kind: "installation",
      installationId,
    });
    return pages.flatMap((body) => {
      const repos = (body as { repositories?: unknown } | null)?.repositories;
      if (!Array.isArray(repos)) throw new GitHubError("GitHub returned no repositories list", 502);
      return repos.map((r: Record<string, unknown>) => ({
        name: str(r.name),
        owner: str((r.owner as Record<string, unknown> | undefined)?.login),
        description: str(r.description),
        defaultBranch: str(r.default_branch) || "main",
      }));
    });
  }

  /** The recursive tree of `ref`, or `{ notModified: true }` if `etag` still matches. */
  async getTree(
    installationId: string,
    repo: Pick<RepoInfo, "owner" | "name">,
    ref: string,
    etag?: string | null,
  ): Promise<TreeResult> {
    const path = `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}/git/trees/${encodeURIComponent(ref)}?recursive=1`;
    const res = await this.request(path, {
      auth: { kind: "installation", installationId },
      etag,
      allow: [409],
    });
    if (res.status === 304) return { notModified: true };
    // 409: the repository is empty (no commits yet).
    if (res.status === 409)
      return { notModified: false, etag: null, sha: null, truncated: false, entries: [] };
    const body = (await this.json(res, `GET tree ${repo.name}`)) as {
      sha?: unknown;
      truncated?: unknown;
      tree?: unknown;
    };
    if (!Array.isArray(body.tree))
      throw new GitHubError(`GitHub returned no tree for ${repo.name}`, 502);
    const entries: TreeEntry[] = [];
    for (const e of body.tree as Record<string, unknown>[]) {
      if (e.type === "blob" && typeof e.path === "string" && typeof e.sha === "string")
        entries.push({ path: e.path, sha: e.sha, size: typeof e.size === "number" ? e.size : 0 });
    }
    return {
      notModified: false,
      etag: res.headers.get("etag"),
      sha: typeof body.sha === "string" ? body.sha : null,
      truncated: body.truncated === true,
      entries,
    };
  }

  /** A file's contents by blob sha, decoded as UTF-8. */
  async getBlob(
    installationId: string,
    repo: Pick<RepoInfo, "owner" | "name">,
    sha: string,
  ): Promise<string> {
    const path = `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}/git/blobs/${encodeURIComponent(sha)}`;
    const res = await this.request(path, { auth: { kind: "installation", installationId } });
    const body = (await this.json(res, `GET blob ${repo.name}`)) as {
      content?: unknown;
      encoding?: unknown;
    };
    if (typeof body.content !== "string")
      throw new GitHubError(`GitHub returned no content for a blob in ${repo.name}`, 502);
    return body.encoding === "base64"
      ? Buffer.from(body.content, "base64").toString("utf8")
      : body.content;
  }

  /**
   * The 100 most recent runs whose head branch is `branch` (newest first; this can
   * include pull requests *from* a branch of that name), or `{ notModified: true }`
   * if `etag` still matches. Throws GitHubError 403 when the App lacks Actions: Read.
   */
  async listWorkflowRuns(
    installationId: string,
    repo: Pick<RepoInfo, "owner" | "name">,
    branch: string,
    etag?: string | null,
  ): Promise<WorkflowRunsResult> {
    const query = new URLSearchParams({
      branch,
      exclude_pull_requests: "true",
      per_page: "100",
    });
    const path = `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}/actions/runs?${query}`;
    const res = await this.request(path, { auth: { kind: "installation", installationId }, etag });
    if (res.status === 304) return { notModified: true };
    const body = (await this.json(res, `GET runs ${repo.name}`)) as { workflow_runs?: unknown };
    if (!Array.isArray(body.workflow_runs))
      throw new GitHubError(`GitHub returned no workflow runs for ${repo.name}`, 502);
    const runs = (body.workflow_runs as Record<string, unknown>[])
      .map(toWorkflowRun)
      .filter((r): r is WorkflowRun => r !== null);
    return { notModified: false, etag: res.headers.get("etag"), runs };
  }

  private async installationToken(installationId: string): Promise<string> {
    const cached = this.tokens.get(installationId);
    // Refresh 5 minutes before GitHub's 1-hour expiry.
    if (cached && cached.expiresAt - 5 * 60_000 > this.now()) return cached.token;
    const res = await this.request(
      `/app/installations/${encodeURIComponent(installationId)}/access_tokens`,
      { method: "POST", auth: { kind: "app" } },
    );
    const body = (await this.json(res, "POST access_tokens")) as {
      token?: unknown;
      expires_at?: unknown;
    };
    if (typeof body.token !== "string") throw new GitHubError("GitHub returned no token", 502);
    const expiresAt = Date.parse(str(body.expires_at));
    this.tokens.set(installationId, {
      token: body.token,
      expiresAt: Number.isFinite(expiresAt) ? expiresAt : this.now() + 50 * 60_000,
    });
    return body.token;
  }

  private async authorization(auth: Auth): Promise<string> {
    if (auth.kind === "app") {
      const jwt = createAppJwt(
        this.options.appId,
        this.options.privateKey,
        Math.floor(this.now() / 1000),
      );
      return `Bearer ${jwt}`;
    }
    return `Bearer ${await this.installationToken(auth.installationId)}`;
  }

  private async request(pathOrUrl: string, opts: RequestOptions): Promise<Response> {
    const url = pathOrUrl.startsWith("/") ? `${this.baseUrl}${pathOrUrl}` : pathOrUrl;
    const method = opts.method ?? "GET";
    for (let attempt = 1; ; attempt++) {
      const headers: Record<string, string> = {
        Accept: "application/vnd.github+json",
        Authorization: await this.authorization(opts.auth),
        "X-GitHub-Api-Version": API_VERSION,
        "User-Agent": "catalog-sync",
      };
      if (opts.etag) headers["If-None-Match"] = opts.etag;
      const res = await this.fetchImpl(url, {
        method,
        headers,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const wait = rateLimitWaitMs(res, this.now());
      const retryable = wait !== null || res.status >= 500;
      if (!retryable || attempt === MAX_ATTEMPTS) {
        if (res.ok || res.status === 304 || opts.allow?.includes(res.status)) return res;
        throw new GitHubError(
          `GitHub ${method} ${new URL(url).pathname} returned ${res.status}`,
          res.status,
        );
      }
      const delay = wait ?? 1000 * 2 ** (attempt - 1);
      if (delay > MAX_RATE_LIMIT_WAIT_MS)
        throw new GitHubError(
          `GitHub rate limit resets in ${Math.round(delay / 60_000)} minutes`,
          res.status,
        );
      await res.body?.cancel();
      await this.sleep(delay);
    }
  }

  private async json(res: Response, what: string): Promise<unknown> {
    try {
      return await res.json();
    } catch {
      throw new GitHubError(`GitHub ${what} returned invalid JSON`, 502);
    }
  }

  private async paginate(path: string, auth: Auth): Promise<unknown[]> {
    const bodies: unknown[] = [];
    let url: string | null = `${this.baseUrl}${path}`;
    for (let page = 0; url; page++) {
      // A cut-off list would read as "repos were removed", so fail instead.
      if (page === MAX_PAGES)
        throw new GitHubError(`GitHub ${path} has more than ${MAX_PAGES} pages`, 502);
      const res = await this.request(url, { auth });
      bodies.push(await this.json(res, `GET ${path}`));
      url = nextLink(res.headers.get("link"), this.baseUrl);
    }
    return bodies;
  }
}

/** The rel="next" URL from a Link header, only if it stays on `baseUrl`. */
export function nextLink(link: string | null, baseUrl: string): string | null {
  const next = link?.split(",").find((part) => /rel="next"/.test(part));
  const url = next && /<([^>]+)>/.exec(next)?.[1];
  return url && url.startsWith(`${baseUrl}/`) ? url : null;
}
