import { describe, expect, it } from "vitest";
import { GitHubApp, GitHubError, nextLink, rateLimitWaitMs } from "./client";
import { createAppJwt } from "./app-jwt";
import { FAKE_BASE_URL, FakeGitHub, testKeyPair, type FakeRepo } from "./testing/fake-github";

const keys = testKeyPair();
const repo = (name: string, files: Record<string, string>): FakeRepo => ({
  name,
  description: `${name} repo`,
  defaultBranch: "main",
  files,
});

function setup(repos: FakeRepo[] = [repo("api", { "README.md": "# API\n" })]) {
  let clock = Date.parse("2026-12-04T12:00:00Z");
  const sleeps: number[] = [];
  const fake = new FakeGitHub({
    appId: "42",
    publicKey: keys.publicKey,
    installations: [{ id: 7, account: { id: 900, login: "acme" }, repos }],
    now: () => clock,
  });
  const app = new GitHubApp({
    appId: "42",
    privateKey: keys.privateKey,
    baseUrl: FAKE_BASE_URL,
    fetch: fake.fetch,
    now: () => clock,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
  });
  return { fake, app, sleeps, advance: (ms: number) => (clock += ms), now: () => clock };
}

describe("GitHubApp auth", () => {
  it("lists installations with an App JWT", async () => {
    const { app, fake } = setup();
    expect(await app.listInstallations()).toEqual([
      { id: "7", account: { id: "900", login: "acme", type: "Organization" } },
    ]);
    expect(fake.requests.map((r) => r.auth)).toEqual(["app"]);
  });

  it("uses an installation token for every repo request, and reuses it", async () => {
    const { app, fake } = setup();
    const [r] = await app.listRepos("7");
    const tree = await app.getTree("7", r!, "main");
    expect(tree.notModified).toBe(false);
    if (tree.notModified) return;
    expect(await app.getBlob("7", r!, tree.entries[0]!.sha)).toBe("# API\n");
    const repoCalls = fake.requests.filter((q) => !q.path.startsWith("/app/"));
    expect(repoCalls.map((q) => q.auth)).toEqual(["installation", "installation", "installation"]);
    expect(fake.requestsTo("/app/installations/7/access_tokens")).toHaveLength(1);
  });

  it("refreshes the installation token before it expires", async () => {
    const { app, fake, advance } = setup();
    await app.listRepos("7");
    advance(56 * 60_000);
    await app.listRepos("7");
    expect(fake.requestsTo("/app/installations/7/access_tokens")).toHaveLength(2);
  });

  it("is rejected by the fake without a valid token (the fake enforces auth)", async () => {
    const { fake } = setup();
    const res = await fake.fetch(`${FAKE_BASE_URL}/installation/repositories`, {
      headers: { authorization: "Bearer ghp_personal" },
    });
    expect(res.status).toBe(401);
    const wrongKey = createAppJwt("42", testKeyPair().privateKey, Math.floor(Date.now() / 1000));
    const res2 = await fake.fetch(`${FAKE_BASE_URL}/app/installations`, {
      headers: { authorization: `Bearer ${wrongKey}` },
    });
    expect(res2.status).toBe(401);
  });
});

describe("GitHubApp requests", () => {
  it("follows pagination", async () => {
    const { app, fake } = setup(["a", "b", "c"].map((n) => repo(n, { "README.md": n })));
    fake.pageSize = 2;
    expect((await app.listRepos("7")).map((r) => r.name)).toEqual(["a", "b", "c"]);
  });

  it("sends If-None-Match and reports 304 as not modified", async () => {
    const { app, fake } = setup();
    const first = await app.getTree("7", { owner: "acme", name: "api" }, "main");
    if (first.notModified) throw new Error("expected a tree");
    expect(first.etag).toMatch(/^".+"$/);
    const second = await app.getTree("7", { owner: "acme", name: "api" }, "main", first.etag);
    expect(second).toEqual({ notModified: true });
    expect(fake.requests.at(-1)!.status).toBe(304);
  });

  it("treats an empty repo as an empty tree", async () => {
    const { app } = setup([repo("empty", {})]);
    expect(await app.getTree("7", { owner: "acme", name: "empty" }, "main")).toEqual({
      notModified: false,
      etag: null,
      sha: null,
      truncated: false,
      entries: [],
    });
  });

  it("waits until x-ratelimit-reset after a 403 with no remaining requests, then succeeds", async () => {
    const { app, fake, sleeps, now } = setup();
    await app.listRepos("7"); // mint the token first
    fake.rateLimitReset = Math.floor(now() / 1000) + 120;
    fake.rateLimitNext = 1;
    expect((await app.listRepos("7")).map((r) => r.name)).toEqual(["api"]);
    expect(sleeps).toEqual([121_000]);
  });

  it("gives up on a rate limit that resets more than an hour away", async () => {
    const { app, fake, now } = setup();
    fake.rateLimitReset = Math.floor(now() / 1000) + 2 * 60 * 60;
    fake.rateLimitNext = 1;
    await expect(app.listInstallations()).rejects.toThrow(/rate limit resets in/);
  });

  it("retries server errors with backoff, then throws GitHubError", async () => {
    const { app, fake, sleeps } = setup();
    fake.failTrees.add("api");
    const err = await app.getTree("7", { owner: "acme", name: "api" }, "main").catch((e) => e);
    expect(err).toBeInstanceOf(GitHubError);
    expect((err as GitHubError).status).toBe(500);
    expect(sleeps).toEqual([1000, 2000, 4000]);
  });

  it("throws on a missing repo without retrying", async () => {
    const { app, sleeps } = setup();
    await expect(app.getTree("7", { owner: "acme", name: "nope" }, "main")).rejects.toThrow(
      /returned 404/,
    );
    expect(sleeps).toEqual([]);
  });
});

describe("rateLimitWaitMs", () => {
  const res = (status: number, headers: Record<string, string>) =>
    new Response(null, { status, headers });
  it("prefers retry-after, then x-ratelimit-reset, and ignores plain 403s", () => {
    expect(rateLimitWaitMs(res(429, { "retry-after": "30" }), 0)).toBe(30_000);
    expect(
      rateLimitWaitMs(res(403, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "10" }), 4000),
    ).toBe(7000);
    expect(rateLimitWaitMs(res(403, {}), 0)).toBeNull();
    expect(rateLimitWaitMs(res(200, { "retry-after": "5" }), 0)).toBeNull();
  });
});

describe("nextLink", () => {
  it("only follows links on the same API host", () => {
    const base = "https://api.github.com";
    expect(nextLink(`<${base}/x?page=2>; rel="next"`, base)).toBe(`${base}/x?page=2`);
    expect(nextLink(`<https://evil.example/x>; rel="next"`, base)).toBeNull();
    expect(nextLink(null, base)).toBeNull();
  });
});

// Spec 05, "GitHub client and fake": recent default-branch runs for CI status.
describe("GitHubApp.listWorkflowRuns", () => {
  it("drops runs without a status or an updated time instead of guessing them", async () => {
    const ctx = setup([
      repo("api", { ".github/workflows/ci.yml": "on: push\njobs:\n  t:\n    runs-on: x\n" }),
    ]);
    ctx.fake.addRun("api", { path: ".github/workflows/ci.yml", updated_at: undefined });
    ctx.fake.addRun("api", { path: ".github/workflows/ci.yml", status: undefined });
    const kept = ctx.fake.addRun("api", { path: ".github/workflows/ci.yml" });
    const result = await ctx.app.listWorkflowRuns("7", { owner: "acme", name: "api" }, "main");
    expect(result.notModified ? [] : result.runs.map((r) => r.id)).toEqual([String(kept.id)]);
  });

  const api = { owner: "acme", name: "api" };
  const workflowRepo = () =>
    repo("api", {
      "README.md": "# API\n",
      ".github/workflows/ci.yml": "name: CI\non: push\njobs:\n  test:\n    runs-on: x\n",
    });
  const sha = (c: string) => c.repeat(40);

  /**
   * The spec types updatedAt as a string without fixing its format, so compare
   * instants: "2026-12-04T10:00:00Z" and "2026-12-04T10:00:00.000Z" are equal.
   */
  const instants = (result: Awaited<ReturnType<GitHubApp["listWorkflowRuns"]>>) =>
    result.notModified
      ? result
      : {
          ...result,
          runs: result.runs.map((r) => ({ ...r, updatedAt: new Date(r.updatedAt).toISOString() })),
        };

  /** Two runs of ci.yml on main, added oldest first. */
  function withRuns() {
    const ctx = setup([workflowRepo()]);
    ctx.fake.addRun("api", {
      id: 1001,
      name: "CI",
      path: ".github/workflows/ci.yml",
      run_number: 7,
      status: "completed",
      conclusion: "success",
      event: "push",
      head_sha: sha("a"),
      html_url: "https://github.com/acme/api/actions/runs/1001",
      updated_at: "2026-12-04T10:00:00Z",
    });
    ctx.fake.addRun("api", {
      id: 1002,
      name: "CI",
      path: ".github/workflows/ci.yml",
      run_number: 8,
      status: "in_progress",
      conclusion: null,
      event: "workflow_dispatch",
      head_sha: sha("b"),
      html_url: "https://github.com/acme/api/actions/runs/1002",
      updated_at: "2026-12-04T11:00:00Z",
    });
    return ctx;
  }

  const run1001 = {
    id: "1001",
    name: "CI",
    path: ".github/workflows/ci.yml",
    runNumber: 7,
    status: "completed",
    conclusion: "success",
    event: "push",
    headSha: "a".repeat(40),
    url: "https://github.com/acme/api/actions/runs/1001",
    updatedAt: "2026-12-04T10:00:00.000Z",
  };
  const run1002 = {
    id: "1002",
    name: "CI",
    path: ".github/workflows/ci.yml",
    runNumber: 8,
    status: "in_progress",
    conclusion: null,
    event: "workflow_dispatch",
    headSha: "b".repeat(40),
    url: "https://github.com/acme/api/actions/runs/1002",
    updatedAt: "2026-12-04T11:00:00.000Z",
  };

  // AC: listWorkflowRuns sends branch, exclude_pull_requests=true, per_page=100, returns
  // parsed runs with an ETag, and returns { notModified: true } when the ETag matches.
  it("asks for the branch's 100 latest runs with an installation token", async () => {
    const { app, fake } = withRuns();
    await app.listWorkflowRuns("7", api, "main");
    const calls = fake.requestsTo("/repos/acme/api/actions/runs");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: "GET", status: 200, auth: "installation" });
    const query = new URL(calls[0]!.path, FAKE_BASE_URL).searchParams;
    expect(query.get("branch")).toBe("main");
    expect(query.get("exclude_pull_requests")).toBe("true");
    expect(query.get("per_page")).toBe("100");
  });

  it("returns parsed runs, newest first, with the response's ETag", async () => {
    const { app } = withRuns();
    const result = await app.listWorkflowRuns("7", api, "main");
    expect(instants(result)).toEqual({
      notModified: false,
      etag: expect.any(String),
      runs: [run1002, run1001],
    });
    if (result.notModified) return;
    expect(result.etag).not.toBe("");
  });

  it("sends the ETag back and reports a 304 as not modified, until a new run lands", async () => {
    const { app, fake } = withRuns();
    const first = await app.listWorkflowRuns("7", api, "main");
    if (first.notModified) throw new Error("expected runs on the first request");

    expect(await app.listWorkflowRuns("7", api, "main", first.etag)).toEqual({
      notModified: true,
    });
    expect(fake.requests.at(-1)).toMatchObject({ status: 304 });

    fake.addRun("api", {
      id: 1003,
      name: "CI",
      path: ".github/workflows/ci.yml",
      run_number: 9,
      status: "completed",
      conclusion: "failure",
      event: "push",
      head_sha: sha("c"),
      html_url: "https://github.com/acme/api/actions/runs/1003",
      updated_at: "2026-12-04T12:00:00Z",
    });
    const third = await app.listWorkflowRuns("7", api, "main", first.etag);
    expect(instants(third)).toEqual({
      notModified: false,
      etag: expect.any(String),
      runs: [
        {
          id: "1003",
          name: "CI",
          path: ".github/workflows/ci.yml",
          runNumber: 9,
          status: "completed",
          conclusion: "failure",
          event: "push",
          headSha: "c".repeat(40),
          url: "https://github.com/acme/api/actions/runs/1003",
          updatedAt: "2026-12-04T12:00:00.000Z",
        },
        run1002,
        run1001,
      ],
    });
    if (!third.notModified) expect(third.etag).not.toBe(first.etag);
  });

  it("leaves out runs on other branches", async () => {
    const { app, fake } = withRuns();
    fake.addRun("api", {
      id: 2001,
      name: "CI",
      path: ".github/workflows/ci.yml",
      run_number: 10,
      status: "completed",
      conclusion: "failure",
      event: "push",
      head_sha: sha("d"),
      html_url: "https://github.com/acme/api/actions/runs/2001",
      updated_at: "2026-12-04T12:30:00Z",
      head_branch: "feature/x",
    });
    const result = await app.listWorkflowRuns("7", api, "main");
    expect(instants(result)).toEqual({
      notModified: false,
      etag: expect.any(String),
      runs: [run1002, run1001],
    });
  });

  it("returns no runs for a repo that has none yet", async () => {
    const { app } = setup([workflowRepo()]);
    const result = await app.listWorkflowRuns("7", api, "main");
    expect(result).toMatchObject({ notModified: false, runs: [] });
  });

  // AC: A non-https:// html_url is returned as url: null; a path with @ref is cut at the @.
  it("drops non-https run URLs and cuts @ref off workflow paths", async () => {
    const { app, fake } = setup([workflowRepo()]);
    const base = {
      name: "CI",
      status: "completed",
      conclusion: "success",
      event: "push",
      updated_at: "2026-12-04T09:00:00Z",
    };
    fake.addRun("api", {
      ...base,
      id: 1,
      run_number: 1,
      head_sha: sha("1"),
      path: ".github/workflows/ci.yml@refs/heads/main",
      html_url: "http://github.com/acme/api/actions/runs/1",
    });
    fake.addRun("api", {
      ...base,
      id: 2,
      run_number: 2,
      head_sha: sha("2"),
      path: ".github/workflows/ci.yml",
      html_url: "javascript:alert(1)",
    });
    const result = await app.listWorkflowRuns("7", api, "main");
    if (result.notModified) throw new Error("expected runs");
    expect(result.runs.map((r) => [r.id, r.path, r.url])).toEqual([
      ["2", ".github/workflows/ci.yml", null],
      ["1", ".github/workflows/ci.yml", null],
    ]);
  });

  // AC: With the fake's forbidActions set, the call throws GitHubError with status 403.
  it("throws GitHubError 403 without retrying when Actions access is forbidden", async () => {
    const { app, fake, sleeps } = withRuns();
    fake.forbidActions.add("api");
    const err = await app.listWorkflowRuns("7", api, "main").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GitHubError);
    expect((err as GitHubError).status).toBe(403);
    expect(sleeps).toEqual([]);
    expect(fake.requestsTo("/repos/acme/api/actions/runs").map((r) => r.status)).toEqual([403]);
  });

  it('forbids every repo with "*" and only the named repos otherwise', async () => {
    const { app, fake } = setup([workflowRepo(), repo("web", { "README.md": "# Web\n" })]);
    fake.forbidActions.add("web");
    // A different repo being forbidden doesn't affect this one.
    expect(await app.listWorkflowRuns("7", api, "main")).toMatchObject({ notModified: false });
    fake.forbidActions.add("*");
    const err = await app.listWorkflowRuns("7", api, "main").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GitHubError);
    expect((err as GitHubError).status).toBe(403);
  });
});
