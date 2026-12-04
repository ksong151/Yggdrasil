// pnpm seed: analyze fixtures/orgs/acme and upsert it into Postgres. Idempotent:
// each run replaces the org's derived rows, so running twice gives the same data.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeOrg } from "@catalog/analyzers";
import { loadOrg } from "@catalog/analyzers/load";
import { prisma } from "./client";
import { DEMO_ORG as ORG, DEMO_USER } from "./demo";
import { toRows } from "./rows";
import { writeOrgRows } from "./write";

async function main(): Promise<void> {
  const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../fixtures");
  const repos = loadOrg(path.join(fixtures, "orgs", ORG.id));
  const analysis = analyzeOrg(repos);
  const rows = toRows(
    ORG,
    repos.map((r) => r.metadata),
    analysis,
  );

  const existing = await prisma.org.findUnique({ where: { id: ORG.id } });
  if (existing?.githubOrgId) {
    throw new Error(
      `org "${ORG.id}" is a GitHub-synced org; refusing to overwrite it with fixture data`,
    );
  }

  await prisma.$transaction(
    async (tx) => {
      // syncHash: null so a sync never mistakes seeded rows for its own.
      await tx.org.upsert({
        where: { id: ORG.id },
        create: rows.org,
        update: { name: ORG.name, syncHash: null },
      });
      await writeOrgRows(tx, rows);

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
      `(${analysis.edges.length} internal), ${rows.docs.length} docs, ${rows.workflows.length} workflows, ${warnings} warnings.`,
  );
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
