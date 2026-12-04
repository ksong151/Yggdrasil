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
