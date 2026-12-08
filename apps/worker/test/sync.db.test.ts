// Integration test against a real Postgres (run with `pnpm test:db` after
// `pnpm db:migrate`; CI does). Covers what the in-memory store can't: the
// Prisma row write, the unchanged-sync skip, org mapping, and the SKIP LOCKED queue.
import { afterAll, describe, expect, it } from "vitest";
import { analyzeOrg } from "@catalog/analyzers";
import { loadOrg } from "@catalog/analyzers/load";
import {
  enqueueSync,
  getService,
  listServices,
  orgSyncStatus,
  PAGE_SIZE,
  prisma,
  prismaSyncQueue,
  prismaSyncStore,
} from "@catalog/db";
import { toRows } from "@catalog/db/rows";
import { syncInstallation } from "../src/sync";
import { acmeOnFakeGitHub, FIXTURES, INSTALLATION_ID } from "./helpers";

const QUEUE_INSTALLATION = "db-test-queue";
let orgId = "";

/** Key-order-independent, sorted copy of `rows`, for comparing row sets. */
function canonical<T>(rows: T[]): unknown[] {
  const sortKeys = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(sortKeys)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]),
          )
        : v;
  return rows
    .map((r) => JSON.stringify(sortKeys(r)))
    .sort()
    .map((r) => JSON.parse(r) as unknown);
}

afterAll(async () => {
  if (orgId) await prisma.org.delete({ where: { id: orgId } }).catch(() => undefined);
  await prisma.syncJob.deleteMany({ where: { installationId: QUEUE_INSTALLATION } });
  await prisma.$disconnect();
});

async function catalogRows(id: string) {
  const services = await prisma.service.findMany({ where: { orgId: id }, orderBy: { id: "asc" } });
  const ids = services.map((s) => s.id);
  const strip = <T extends { id: string }>(rows: T[]) => rows.map(({ id: _id, ...rest }) => rest);
  return {
    repos: canonical(await prisma.repo.findMany({ where: { orgId: id } })),
    services: canonical(services),
    owners: canonical(strip(await prisma.owner.findMany({ where: { serviceId: { in: ids } } }))),
    dependencies: canonical(
      strip(await prisma.dependency.findMany({ where: { serviceId: { in: ids } } })),
    ),
    docs: canonical(strip(await prisma.doc.findMany({ where: { serviceId: { in: ids } } }))),
    facts: canonical(strip(await prisma.fact.findMany({ where: { serviceId: { in: ids } } }))),
    workflows: canonical(
      strip(await prisma.workflow.findMany({ where: { serviceId: { in: ids } } })),
    ),
  };
}

describe("sync into Postgres", () => {
  const env = acmeOnFakeGitHub();
  const sync = () =>
    syncInstallation({ github: env.github, store: prismaSyncStore }, INSTALLATION_ID);

  it("writes the same rows as the seed pipeline, under an org mapped by GitHub id", async () => {
    const summary = await sync();
    orgId = summary.orgId;
    const org = await prisma.org.findUniqueOrThrow({ where: { id: orgId } });
    expect(org).toMatchObject({ githubOrgId: "900", githubInstallationId: "7", name: "acme" });
    // "acme" is reserved for the fixture org, so the GitHub org gets "<login>-<github id>".
    expect(orgId).toBe("acme-900");

    const repos = loadOrg(FIXTURES);
    const expected = toRows(
      { id: orgId, name: "acme" },
      repos.map((r) => r.metadata),
      analyzeOrg(repos),
    );
    const actual = await catalogRows(orgId);
    expect(actual.repos).toEqual(canonical(expected.repos));
    expect(actual.services).toEqual(canonical(expected.services));
    expect(actual.owners).toEqual(
      canonical(expected.owners.map((o) => ({ sourceLine: null, ...o }))),
    );
    expect(actual.dependencies).toEqual(canonical(expected.dependencies));
    expect(actual.docs).toEqual(canonical(expected.docs));
    expect(actual.facts).toEqual(
      canonical(expected.facts.map((f) => ({ sourceLine: null, ...f }))),
    );
    expect(actual.workflows).toEqual(canonical(expected.workflows));
    // inventory-service: ci.yaml; each storefront package: its own workflow + release.yml.
    expect(actual.workflows).toHaveLength(7);
    expect(await prisma.syncSnapshot.count({ where: { orgId } })).toBe(13);
  });

  it("serializes overlapping syncs of the same org (no duplicate rows)", async () => {
    // Force a rewrite, then run two syncs at once (as two workers, or pnpm sync next to pnpm worker would).
    await prisma.org.update({ where: { id: orgId }, data: { syncHash: null } });
    const results = await Promise.all([sync(), sync()]);
    expect(results.map((r) => r.wroteRows).sort()).toEqual([false, true]);
    const docs = await prisma.doc.findMany({ where: { service: { orgId } } });
    const keys = docs.map((d) => `${d.serviceId}:${d.path}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("re-syncs without touching a single catalog row", async () => {
    const before = await prisma.fact.findMany({
      where: { service: { orgId } },
      orderBy: { id: "asc" },
    });
    const summary = await sync();
    expect(summary).toMatchObject({ orgId, unchanged: 13, wroteRows: false });
    const after = await prisma.fact.findMany({
      where: { service: { orgId } },
      orderBy: { id: "asc" },
    });
    expect(after).toEqual(before); // same ids too: nothing was deleted and recreated
  });
});

describe("sync into Postgres, repo removed", () => {
  it("deletes the repo, its services and its snapshot", async () => {
    const env = acmeOnFakeGitHub();
    const summary = await syncInstallation(
      { github: env.github, store: prismaSyncStore },
      INSTALLATION_ID,
    );
    expect(summary.orgId).toBe(orgId);
    env.fake.removeRepo("inventory-service");
    await syncInstallation({ github: env.github, store: prismaSyncStore }, INSTALLATION_ID);
    expect(await prisma.repo.count({ where: { orgId, name: "inventory-service" } })).toBe(0);
    expect(
      await prisma.service.count({ where: { orgId, repo: { name: "inventory-service" } } }),
    ).toBe(0);
    expect(await prisma.service.count({ where: { id: `${orgId}.inventory-service` } })).toBe(0);
    expect(await prisma.syncSnapshot.count({ where: { orgId, repo: "inventory-service" } })).toBe(
      0,
    );
  });
});

describe("read side on Postgres: blast radius and CI filter (spec 06)", () => {
  it("walks dependents transitively and filters the catalog by CI badge", async () => {
    const env = acmeOnFakeGitHub();
    env.fake.addRun("storefront", {
      path: ".github/workflows/checkout-api.yml",
      conclusion: "failure",
    });
    env.fake.addRun("inventory-service", { path: ".github/workflows/ci.yaml" });
    await syncInstallation({ github: env.github, store: prismaSyncStore }, INSTALLATION_ID);

    const status = await orgSyncStatus(orgId);
    expect(status.connected).toBe(true);
    expect(Date.now() - (status.syncedAt?.getTime() ?? 0)).toBeLessThan(60_000);
    expect(await orgSyncStatus("no-such-org")).toEqual({ syncedAt: null, connected: false });

    const uiKit = await getService(`${orgId}.ui-kit`);
    const direct = uiKit?.blastRadius.filter((b) => b.depth === 1).map((b) => b.name);
    expect(direct).toEqual(expect.arrayContaining(["admin-console", "cart-widget"]));
    expect(uiKit?.blastRadius.every((b) => b.id.startsWith(`${orgId}.`))).toBe(true);
    expect(uiKit?.blastRadius.some((b) => b.id === `${orgId}.ui-kit`)).toBe(false);

    const failing = await listServices(orgId, { page: 1, ci: "failing" });
    expect(failing).toMatchObject({ total: 1, items: [{ name: "checkout-api", ci: "failing" }] });
    const passing = await listServices(orgId, { page: 1, ci: "passing" });
    expect(passing.items.map((i) => i.name)).toEqual(["inventory-service"]);
    const all = await listServices(orgId, { page: 1 });
    const none = await listServices(orgId, { page: 1, ci: "none" });
    expect(none.total).toBe(all.total - 2);
    expect(none.items.every((i) => i.ci === null)).toBe(true);
    // Paging runs after the filter: page 1 is full up to PAGE_SIZE, page 2 holds the rest.
    expect(none.items).toHaveLength(Math.min(none.total, PAGE_SIZE));
    const page2 = await listServices(orgId, { page: 2, ci: "none" });
    expect(page2).toMatchObject({ total: none.total, page: 2 });
    expect(page2.items).toHaveLength(Math.max(0, none.total - PAGE_SIZE));
  });
});

describe("sync into Postgres, CI runs (spec 05)", () => {
  it("stores the latest run per workflow, serves it to the read side, and drops it with its repo", async () => {
    const env = acmeOnFakeGitHub();
    env.fake.addRun("storefront", {
      path: ".github/workflows/checkout-api.yml",
      name: "Checkout API",
    });
    env.fake.addRun("storefront", {
      path: ".github/workflows/checkout-api.yml",
      name: "Checkout API",
      conclusion: "failure",
      html_url: "javascript:alert(1)",
    });
    const sync = () =>
      syncInstallation({ github: env.github, store: prismaSyncStore }, INSTALLATION_ID);
    await sync();

    const runs = await prisma.ciRun.findMany({
      where: { orgId },
      orderBy: { workflowPath: "asc" },
    });
    expect(runs).toMatchObject([
      {
        repo: "storefront",
        workflowPath: ".github/workflows/checkout-api.yml",
        workflowName: "Checkout API",
        runNumber: 2,
        status: "completed",
        conclusion: "failure",
        url: null, // not https: never stored
      },
    ]);
    expect(
      (
        await prisma.syncSnapshot.findUniqueOrThrow({
          where: { orgId_repo: { orgId, repo: "storefront" } },
        })
      ).ciEtag,
    ).toMatch(/^"/);

    const detail = await getService(`${orgId}.checkout-api`);
    expect(detail?.ci.map((w) => [w.path, w.run?.state ?? null])).toEqual([
      [".github/workflows/checkout-api.yml", "failing"],
      [".github/workflows/release.yml", null],
    ]);
    expect(detail?.sources.map((s) => s.path)).toContain(".github/workflows/checkout-api.yml");
    const list = await listServices(orgId, { page: 1 });
    const badges = Object.fromEntries(list.items.map((i) => [i.name, i.ci]));
    expect(badges).toMatchObject({
      "checkout-api": "failing",
      "storefront-web": null, // its workflows have no runs yet
      "inventory-service": null,
    });

    // A new run with no file change: rows replaced in place, ETag moved on.
    const etagOf = async () =>
      (
        await prisma.syncSnapshot.findUniqueOrThrow({
          where: { orgId_repo: { orgId, repo: "storefront" } },
        })
      ).ciEtag;
    const firstEtag = await etagOf();
    env.fake.addRun("storefront", {
      path: ".github/workflows/checkout-api.yml",
      name: "Checkout API",
    });
    const second = await sync();
    expect(second).toMatchObject({ wroteRows: false, ci: { updated: 1 } });
    const latest = () =>
      prisma.ciRun.findMany({ where: { orgId }, select: { runNumber: true, conclusion: true } });
    expect(await latest()).toEqual([{ runNumber: 3, conclusion: "success" }]);
    const secondEtag = await etagOf();
    expect(secondEtag).not.toBe(firstEtag);

    // Nothing new: a 304 keeps the rows and the ETag.
    const third = await sync();
    expect(third.ci.updated).toBe(0);
    expect(await latest()).toEqual([{ runNumber: 3, conclusion: "success" }]);
    expect(await etagOf()).toBe(secondEtag);

    env.fake.removeRepo("storefront");
    await sync();
    expect(await prisma.ciRun.count({ where: { orgId } })).toBe(0);
  });
});

describe("Postgres sync queue", () => {
  it("dedupes queued jobs, hands each job to exactly one claimer, and records results", async () => {
    const a = await enqueueSync(QUEUE_INSTALLATION, "api");
    const b = await enqueueSync(QUEUE_INSTALLATION, "poll");
    expect(b).toEqual({ id: a.id, created: false });

    // Claim concurrently until our job comes up; release anyone else's (shared dev DB).
    const claimed: string[] = [];
    let mine = 0;
    for (let i = 0; i < 20 && mine === 0; i++) {
      const claims = await Promise.all([prismaSyncQueue.claim(), prismaSyncQueue.claim()]);
      for (const c of claims) {
        if (!c) continue;
        if (c.installationId === QUEUE_INSTALLATION) {
          mine++;
          expect(c).toMatchObject({ id: a.id, reason: "api", attempts: 1 });
        } else claimed.push(c.id);
      }
      if (claims.every((c) => c === null)) break;
    }
    for (const id of claimed) {
      await prisma.syncJob.update({ where: { id }, data: { status: "queued" } });
    }
    expect(mine).toBe(1);

    // A running job doesn't block a new one from being queued, but it isn't
    // claimable while the first is still running (one sync per installation).
    expect((await enqueueSync(QUEUE_INSTALLATION, "poll")).created).toBe(true);
    const next = await prismaSyncQueue.claim();
    expect(next?.installationId).not.toBe(QUEUE_INSTALLATION);
    if (next) await prisma.syncJob.update({ where: { id: next.id }, data: { status: "queued" } });

    await prismaSyncQueue.finish(a.id, "boom");
    expect(await prisma.syncJob.findUniqueOrThrow({ where: { id: a.id } })).toMatchObject({
      status: "failed",
      error: "boom",
    });
  });
});
