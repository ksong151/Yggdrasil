// Integration test against a real Postgres (run with `pnpm test:db` after
// `pnpm db:migrate`; CI does). Covers what the in-memory store can't: the
// Prisma row write, the unchanged-sync skip, org mapping, and the SKIP LOCKED queue.
import { afterAll, describe, expect, it } from "vitest";
import { analyzeOrg } from "@catalog/analyzers";
import { loadOrg } from "@catalog/analyzers/load";
import { enqueueSync, prisma, prismaSyncQueue, prismaSyncStore } from "@catalog/db";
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
    // The fixture org may already own the "acme" slug (pnpm seed); then the GitHub org gets "acme-900".
    expect(["acme", "acme-900"]).toContain(orgId);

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
    expect(await prisma.syncSnapshot.count({ where: { orgId } })).toBe(13);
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

describe("Postgres sync queue", () => {
  it("dedupes queued jobs, hands each job to exactly one claimer, and records results", async () => {
    const a = await enqueueSync(QUEUE_INSTALLATION, "api");
    const b = await enqueueSync(QUEUE_INSTALLATION, "poll");
    expect(b).toEqual({ id: a.id, created: false });

    // Claim concurrently; only our job may be queued by this test, so filter to it.
    const claims = await Promise.all([prismaSyncQueue.claim(), prismaSyncQueue.claim()]);
    const ours = claims.filter((c) => c?.installationId === QUEUE_INSTALLATION);
    expect(ours).toHaveLength(1);
    expect(ours[0]).toMatchObject({ id: a.id, reason: "api", attempts: 1 });

    // A running job doesn't block a new one from being queued.
    expect((await enqueueSync(QUEUE_INSTALLATION, "poll")).created).toBe(true);

    await prismaSyncQueue.finish(a.id, "boom");
    expect(await prisma.syncJob.findUniqueOrThrow({ where: { id: a.id } })).toMatchObject({
      status: "failed",
      error: "boom",
    });
  });
});
