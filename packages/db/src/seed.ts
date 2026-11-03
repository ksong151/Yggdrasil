// pnpm seed: analyze fixtures/orgs/acme and upsert it into Postgres. Idempotent:
// each run replaces the org's derived rows, so running twice gives the same data.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeOrg } from "@catalog/analyzers";
import { loadOrg } from "@catalog/analyzers/load";
import { prisma } from "./client";
import { toRows } from "./rows";

export const DEMO_USER = { email: "demo@example.com", name: "Demo User" };
const ORG = { id: "acme", name: "Acme Outfitters" };

async function main(): Promise<void> {
  const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../fixtures");
  const repos = loadOrg(path.join(fixtures, "orgs", ORG.id));
  const analysis = analyzeOrg(repos);
  const rows = toRows(
    ORG,
    repos.map((r) => r.metadata),
    analysis,
  );

  await prisma.$transaction(
    async (tx) => {
      await tx.org.upsert({ where: { id: ORG.id }, create: rows.org, update: { name: ORG.name } });
      // Derived rows are rebuilt from scratch; services and repos are upserted so ids stay stable.
      await tx.service.deleteMany({
        where: { orgId: ORG.id, id: { notIn: rows.services.map((s) => s.id) } },
      });
      await tx.repo.deleteMany({
        where: { orgId: ORG.id, id: { notIn: rows.repos.map((r) => r.id) } },
      });
      const serviceIds = rows.services.map((s) => s.id);
      await tx.fact.deleteMany({ where: { serviceId: { in: serviceIds } } });
      await tx.owner.deleteMany({ where: { serviceId: { in: serviceIds } } });
      await tx.dependency.deleteMany({ where: { serviceId: { in: serviceIds } } });
      await tx.doc.deleteMany({ where: { serviceId: { in: serviceIds } } });
      for (const r of rows.repos) {
        await tx.repo.upsert({ where: { id: r.id }, create: r, update: r });
      }
      for (const s of rows.services) {
        await tx.service.upsert({ where: { id: s.id }, create: s, update: s });
      }
      await tx.fact.createMany({ data: rows.facts });
      await tx.owner.createMany({ data: rows.owners });
      await tx.dependency.createMany({ data: rows.dependencies });
      await tx.doc.createMany({ data: rows.docs });

      const user = await tx.user.upsert({
        where: { email: DEMO_USER.email },
        create: DEMO_USER,
        update: { name: DEMO_USER.name },
      });
      await tx.membership.upsert({
        where: { userId_orgId: { userId: user.id, orgId: ORG.id } },
        create: { userId: user.id, orgId: ORG.id },
        update: {},
      });
    },
    { timeout: 30_000 },
  );

  const warnings = analysis.services.flatMap((s) => s.warnings).length + analysis.warnings.length;
  console.info(
    `Seeded ${ORG.id}: ${rows.repos.length} repos, ${rows.services.length} services, ` +
      `${rows.owners.length} owners, ${rows.dependencies.length} dependencies ` +
      `(${analysis.edges.length} internal), ${rows.docs.length} docs, ${warnings} warnings.`,
  );
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
