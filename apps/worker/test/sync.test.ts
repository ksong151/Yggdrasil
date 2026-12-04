import { describe, expect, it } from "vitest";
import { analyzeOrg, fileNeed, FILE_RULES_VERSION } from "@catalog/analyzers";
import { loadOrg } from "@catalog/analyzers/load";
import { toRows, type OrgRows } from "@catalog/db/rows";
import { blobSha, type FakeRequest } from "@catalog/github/testing";
import { syncInstallation } from "../src/sync";
import { acmeOnFakeGitHub, FIXTURES, INSTALLATION_ID, MemoryStore } from "./helpers";

/** What `pnpm seed` writes for the same repos (org name aside). */
function seedRows(): OrgRows {
  const repos = loadOrg(FIXTURES);
  return toRows(
    { id: "acme", name: "acme" },
    repos.map((r) => r.metadata),
    analyzeOrg(repos),
  );
}

async function firstSync() {
  const env = acmeOnFakeGitHub();
  const store = new MemoryStore();
  const summary = await syncInstallation({ github: env.github, store }, INSTALLATION_ID);
  return { ...env, store, summary, rows: () => store.rows.get("acme")! };
}

const blobRequests = (fake: { requests: FakeRequest[] }) =>
  fake.requests.filter((r) => r.path.includes("/git/blobs/"));
const treeRequests = (fake: { requests: FakeRequest[] }) =>
  fake.requests.filter((r) => r.path.includes("/git/trees/"));

describe("syncInstallation against a fake GitHub serving the acme fixtures", () => {
  it("produces exactly the rows `pnpm seed` produces", async () => {
    const { rows, summary } = await firstSync();
    expect(summary).toMatchObject({ orgId: "acme", repos: 13, unchanged: 0, failed: [] });
    expect(rows()).toEqual(seedRows());
  });

  it("maps the installation to an org by GitHub's numeric id", async () => {
    const { store } = await firstSync();
    expect(store.orgs.get("900")).toMatchObject({ id: "acme", installationId: "7" });
  });

  it("makes every request with an App JWT or an installation token", async () => {
    const { fake } = await firstSync();
    expect(fake.requests.length).toBeGreaterThan(13);
    for (const r of fake.requests) {
      expect(r.auth, r.path).toBe(r.path.startsWith("/app/") ? "app" : "installation");
      expect(r.status, r.path).toBeLessThan(400);
    }
  });

  it("downloads only files whose contents the analyzers read", async () => {
    const { fake } = await firstSync();
    const all = loadOrg(FIXTURES).flatMap((r) => Object.entries(r.files));
    const pathsBySha = new Map<string, string[]>();
    for (const [p, c] of all)
      pathsBySha.set(blobSha(c), [...(pathsBySha.get(blobSha(c)) ?? []), p]);
    const fetched = blobRequests(fake).map((r) => r.path.split("/").pop()!);
    expect(fetched.length).toBeGreaterThan(0);
    expect(fetched.length).toBeLessThan(all.length);
    for (const sha of fetched) {
      // Identical contents share a blob; at least one of its paths must need the contents.
      expect(
        pathsBySha.get(sha)!.some((p) => fileNeed(p) === "content"),
        sha,
      ).toBe(true);
    }
    const wanted = all.filter(([p]) => fileNeed(p) === "content").map(([, c]) => blobSha(c));
    expect(new Set(fetched)).toEqual(new Set(wanted));
  });

  it("refetches fully (no If-None-Match) when a snapshot predates the current file rules", async () => {
    const { fake, github, store } = await firstSync();
    for (const s of store.snapshots.get("acme")!.values()) s.rulesVersion = FILE_RULES_VERSION - 1;
    const seen = fake.requests.length;
    const summary = await syncInstallation({ github, store }, INSTALLATION_ID);
    expect(summary.unchanged).toBe(0);
    const trees = treeRequests({ requests: fake.requests.slice(seen) });
    expect(trees.map((r) => r.status)).toEqual(Array(13).fill(200));
    for (const s of store.snapshots.get("acme")!.values())
      expect(s.rulesVersion).toBe(FILE_RULES_VERSION);
  });

  it("drops a repo the installation can no longer see, with its snapshot", async () => {
    const { fake, github, store, rows } = await firstSync();
    fake.removeRepo("inventory-service");
    const summary = await syncInstallation({ github, store }, INSTALLATION_ID);
    expect(summary.repos).toBe(12);
    expect(rows().repos.some((r) => r.name === "inventory-service")).toBe(false);
    expect(rows().services.some((s) => s.id === "acme.inventory-service")).toBe(false);
    expect(store.snapshots.get("acme")!.has("inventory-service")).toBe(false);
  });

  it("re-syncs an unchanged org with conditional requests only: all 304, no rows written", async () => {
    const { fake, github, store, rows } = await firstSync();
    const before = rows();
    const seen = fake.requests.length;
    const summary = await syncInstallation({ github, store }, INSTALLATION_ID);
    const again = fake.requests.slice(seen);
    expect(summary).toMatchObject({ unchanged: 13, wroteRows: false });
    expect(again.filter((r) => r.path.includes("/git/trees/")).map((r) => r.status)).toEqual(
      Array(13).fill(304),
    );
    expect(again.filter((r) => r.path.includes("/git/blobs/"))).toEqual([]);
    expect(store.writes).toBe(1);
    expect(rows()).toEqual(before);
  });

  it("after a push that edits one repo's CODEOWNERS, only that repo's owners change", async () => {
    const { fake, github, store, rows } = await firstSync();
    const before = rows();
    const repo = "shipping-service";
    const path = Object.keys(loadOrg(FIXTURES).find((r) => r.metadata.name === repo)!.files).find(
      (p) => p.endsWith("CODEOWNERS"),
    )!;
    fake.setFile(repo, path, "* @acme/new-owners\n");
    const seen = fake.requests.length;
    const summary = await syncInstallation({ github, store }, INSTALLATION_ID);

    expect(summary).toMatchObject({ unchanged: 12, wroteRows: true });
    const newRequests = fake.requests.slice(seen);
    expect(treeRequests({ requests: newRequests }).filter((r) => r.status === 200)).toHaveLength(1);
    expect(blobRequests({ requests: newRequests })).toHaveLength(1); // just the new CODEOWNERS

    const after = rows();
    const id = `acme.${repo}`;
    expect(after.owners.filter((o) => o.serviceId === id).map((o) => o.handle)).toEqual([
      "@acme/new-owners",
    ]);
    const others = (r: OrgRows) => r.owners.filter((o) => o.serviceId !== id);
    expect(others(after)).toEqual(others(before));
    expect(after.services).toEqual(before.services);
    expect(after.dependencies).toEqual(before.dependencies);
    expect(after.docs).toEqual(before.docs);
  });

  it("keeps syncing other repos when one repo's tree fails, and stores a warning", async () => {
    const env = acmeOnFakeGitHub();
    const store = new MemoryStore();
    env.fake.failTrees.add("inventory-service");
    const summary = await syncInstallation({ github: env.github, store }, INSTALLATION_ID);
    expect(summary.failed.map((f) => f.repo)).toEqual(["inventory-service"]);
    expect(summary.failed[0]!.error).toMatch(/returned 500/);
    const rows = store.rows.get("acme")!;
    expect(rows.services).toHaveLength(seedRows().services.length);
    const warning = rows.facts.find(
      (f) => f.serviceId === "acme.inventory-service" && f.kind === "warning",
    );
    expect(warning?.data).toEqual({
      message: expect.stringMatching(/^sync failed \(.*500\); no files synced yet$/),
    });
    expect(rows.owners.some((o) => o.serviceId === "acme.shipping-service")).toBe(true);
  });

  it("falls back to the last synced files when a repo fails later", async () => {
    const { fake, github, store, rows } = await firstSync();
    const ownersBefore = rows().owners.filter((o) => o.serviceId === "acme.inventory-service");
    fake.failTrees.add("inventory-service");
    fake.setFile("inventory-service", "README.md", "# changed\n"); // forces a 200 path, which then fails
    await syncInstallation({ github, store }, INSTALLATION_ID);
    expect(rows().owners.filter((o) => o.serviceId === "acme.inventory-service")).toEqual(
      ownersBefore,
    );
    expect(
      rows().facts.some(
        (f) =>
          f.serviceId === "acme.inventory-service" &&
          f.kind === "warning" &&
          /showing the last synced files/.test((f.data as { message: string }).message),
      ),
    ).toBe(true);
    // The failure doesn't wipe the stored snapshot, so the next good sync is cheap.
    expect(store.snapshots.get("acme")!.has("inventory-service")).toBe(true);
  });

  it("skips a 2 MB README with a warning citing it, without downloading it", async () => {
    const env = acmeOnFakeGitHub();
    const big = `# Big\n${"x".repeat(2 * 1024 * 1024)}`;
    env.fake.setFile("inventory-service", "README.md", big);
    const store = new MemoryStore();
    await syncInstallation({ github: env.github, store }, INSTALLATION_ID);
    expect(blobRequests(env.fake).some((r) => r.path.endsWith(blobSha(big)))).toBe(false);
    const rows = store.rows.get("acme")!;
    expect(
      rows.facts.find(
        (f) =>
          f.serviceId === "acme.inventory-service" &&
          f.kind === "warning" &&
          f.sourcePath === "README.md",
      )?.data,
    ).toEqual({ message: "skipped: file is 2.0 MB, over the 1 MB limit" });
    expect(
      rows.docs.some((d) => d.serviceId === "acme.inventory-service" && d.path === "README.md"),
    ).toBe(false);
  });

  it("drops the facts of a repo whose files were all deleted", async () => {
    const { fake, github, store, rows } = await firstSync();
    for (const p of Object.keys(
      loadOrg(FIXTURES).find((r) => r.metadata.name === "inventory-service")!.files,
    ))
      fake.setFile("inventory-service", p, null);
    // An emptied repo still exists; it just has no files.
    await syncInstallation({ github, store }, INSTALLATION_ID);
    expect(rows().repos.some((r) => r.name === "inventory-service")).toBe(true);
    expect(rows().docs.some((d) => d.serviceId === "acme.inventory-service")).toBe(false);
  });

  it("waits out a rate limit mid-sync and still completes", async () => {
    const env = acmeOnFakeGitHub();
    const store = new MemoryStore();
    env.fake.rateLimitReset = Math.floor(env.now() / 1000) + 30;
    env.fake.rateLimitNext = 1;
    const summary = await syncInstallation({ github: env.github, store }, INSTALLATION_ID);
    expect(summary.failed).toEqual([]);
    expect(env.sleeps).toEqual([31_000]);
    expect(store.rows.get("acme")).toEqual(seedRows());
  });
});

describe("CI runs (spec 05)", () => {
  const runsRequests = (fake: { requests: FakeRequest[] }) =>
    fake.requests.filter((r) => r.path.includes("/actions/runs"));

  /** acme on the fake GitHub with a few runs on the default branch. */
  function withRuns() {
    const env = acmeOnFakeGitHub();
    const { fake } = env;
    fake.addRun("inventory-service", { path: ".github/workflows/ci.yaml", name: "CI" });
    fake.addRun("inventory-service", {
      path: ".github/workflows/ci.yaml",
      name: "CI",
      conclusion: "failure",
    });
    fake.addRun("storefront", { path: ".github/workflows/ci.yml", name: "Web CI" });
    fake.addRun("storefront", { path: ".github/workflows/checkout-api.yml", name: "Checkout API" });
    // Not on the default branch, a PR *from* a branch named main (it matches branch=main
    // on GitHub), and not a workflow file in the repo: none of these is kept.
    fake.addRun("storefront", { path: ".github/workflows/ci.yml", head_branch: "feature" });
    fake.addRun("storefront", {
      path: ".github/workflows/ci.yml",
      event: "pull_request",
      conclusion: "failure",
    });
    fake.addRun("storefront", { path: "dynamic/dependabot/dependabot-updates" });
    const store = new MemoryStore();
    const sync = () => syncInstallation({ github: env.github, store }, INSTALLATION_ID);
    const runs = (repo: string) =>
      (store.ciRuns.get("acme")?.get(repo) ?? []).map(
        (r) => `${r.path}#${r.runNumber}:${r.conclusion}`,
      );
    return { ...env, store, sync, runs };
  }

  it("stores the latest default-branch run per workflow file, asking only repos with workflows", async () => {
    const { fake, sync, runs, store } = withRuns();
    const summary = await sync();
    expect(summary.ci).toEqual({ updated: 2, unavailable: 0 });
    expect(runs("inventory-service")).toEqual([".github/workflows/ci.yaml#2:failure"]);
    expect(runs("storefront")).toEqual([
      ".github/workflows/checkout-api.yml#1:success",
      ".github/workflows/ci.yml#1:success",
    ]);
    expect(runsRequests(fake).map((r) => r.path)).toEqual([
      "/repos/acme/inventory-service/actions/runs?branch=main&exclude_pull_requests=true&per_page=100",
      "/repos/acme/storefront/actions/runs?branch=main&exclude_pull_requests=true&per_page=100",
    ]);
    expect([...(store.ciRuns.get("acme")?.keys() ?? [])].sort()).toEqual([
      "inventory-service",
      "storefront",
    ]);
  });

  it("re-syncs unchanged runs with a 304 and keeps them", async () => {
    const { fake, sync, runs } = withRuns();
    await sync();
    const before = fake.requests.length;
    const summary = await sync();
    expect(summary).toMatchObject({ wroteRows: false, ci: { updated: 0, unavailable: 0 } });
    expect(runsRequests({ requests: fake.requests.slice(before) }).map((r) => r.status)).toEqual([
      304, 304,
    ]);
    expect(runs("inventory-service")).toEqual([".github/workflows/ci.yaml#2:failure"]);
  });

  it("picks up a new run even when no file changed (no catalog rows rewritten)", async () => {
    const { fake, sync, runs } = withRuns();
    await sync();
    fake.addRun("inventory-service", { path: ".github/workflows/ci.yaml", name: "CI" });
    const summary = await sync();
    expect(summary).toMatchObject({ unchanged: 13, wroteRows: false, ci: { updated: 1 } });
    expect(runs("inventory-service")).toEqual([".github/workflows/ci.yaml#3:success"]);
  });

  it("warns and keeps the stored runs when the App lacks Actions: Read (403)", async () => {
    const { fake, sync, runs, store } = withRuns();
    await sync();
    fake.forbidActions.add("*");
    fake.addRun("inventory-service", { path: ".github/workflows/ci.yaml" });
    const summary = await sync();
    expect(summary).toMatchObject({ failed: [], ci: { updated: 0, unavailable: 2 } });
    expect(runs("inventory-service")).toEqual([".github/workflows/ci.yaml#2:failure"]);
    const warned = store.rows
      .get("acme")!
      .facts.filter(
        (f) =>
          f.kind === "warning" &&
          (f.data as { message: string }).message ===
            "CI status unavailable: the GitHub App needs the Actions: Read permission",
      )
      .map((f) => f.serviceId)
      .sort();
    expect(warned).toEqual([
      "acme.cart-widget",
      "acme.checkout-api",
      "acme.inventory-service",
      "acme.storefront-web",
    ]);
  });

  it("warns on other errors too, keeps the runs, and doesn't fail the sync", async () => {
    const { fake, sync, runs, store } = withRuns();
    await sync();
    fake.failActions.add("inventory-service");
    const summary = await sync();
    expect(summary).toMatchObject({ failed: [], ci: { unavailable: 1 } });
    expect(runs("inventory-service")).toEqual([".github/workflows/ci.yaml#2:failure"]);
    const messages = store.rows
      .get("acme")!
      .facts.filter((f) => f.kind === "warning" && f.serviceId === "acme.inventory-service")
      .map((f) => (f.data as { message: string }).message);
    expect(messages).toEqual([
      "couldn't fetch CI runs: GitHub GET /repos/acme/inventory-service/actions/runs returned 500",
    ]);
  });

  it("refetches runs after an error that hid a workflow-file change", async () => {
    const { fake, sync, runs } = withRuns();
    await sync();
    fake.setFile("storefront", ".github/workflows/checkout-api.yml", null);
    fake.forbidActions.add("storefront");
    await sync(); // files changed, runs unavailable: old runs kept, ETag forgotten
    expect(runs("storefront")).toHaveLength(2);
    fake.forbidActions.clear();
    await sync(); // a full 200, not a 304 against the old workflow list
    expect(runs("storefront")).toEqual([".github/workflows/ci.yml#1:success"]);
  });

  it("drops runs of deleted workflow files, and all runs once a repo has none", async () => {
    const { fake, sync, runs } = withRuns();
    await sync();
    fake.setFile("storefront", ".github/workflows/checkout-api.yml", null);
    fake.setFile("inventory-service", ".github/workflows/ci.yaml", null);
    await sync();
    expect(runs("storefront")).toEqual([".github/workflows/ci.yml#1:success"]);
    expect(runs("inventory-service")).toEqual([]);
    // With no workflow files left, inventory-service isn't asked again.
    const before = fake.requests.length;
    await sync();
    expect(
      runsRequests({ requests: fake.requests.slice(before) }).map((r) => r.path.split("/")[3]),
    ).toEqual(["storefront"]);
  });
});
