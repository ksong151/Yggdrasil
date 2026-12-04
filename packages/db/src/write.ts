// Writes an org's derived rows (from toRows) in one transaction step. Shared by
// `pnpm seed` and the GitHub sync so both write exactly the same way.
import type { Prisma } from "@prisma/client";
import type { OrgRows } from "./rows";

/** Replace the org's repos, services and derived rows with `rows`. Ids stay stable. */
export async function writeOrgRows(tx: Prisma.TransactionClient, rows: OrgRows): Promise<void> {
  const orgId = rows.org.id;
  // Derived rows are rebuilt from scratch; services and repos are upserted so ids stay stable.
  await tx.service.deleteMany({
    where: { orgId, id: { notIn: rows.services.map((s) => s.id) } },
  });
  await tx.repo.deleteMany({ where: { orgId, id: { notIn: rows.repos.map((r) => r.id) } } });
  const serviceIds = rows.services.map((s) => s.id);
  await tx.fact.deleteMany({ where: { serviceId: { in: serviceIds } } });
  await tx.owner.deleteMany({ where: { serviceId: { in: serviceIds } } });
  await tx.dependency.deleteMany({ where: { serviceId: { in: serviceIds } } });
  await tx.doc.deleteMany({ where: { serviceId: { in: serviceIds } } });
  await tx.workflow.deleteMany({ where: { serviceId: { in: serviceIds } } });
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
  await tx.workflow.createMany({ data: rows.workflows });
}
