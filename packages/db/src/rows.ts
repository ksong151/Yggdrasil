// Maps an OrgAnalysis to database rows. Pure, so it can be tested without Postgres.
import { packagePublishers, type OrgAnalysis } from "@catalog/analyzers";
import type { RepoMetadata } from "@catalog/analyzers/load";
import type { Prisma } from "@prisma/client";

export interface OrgInput {
  id: string;
  name: string;
}

export interface OrgRows {
  org: Prisma.OrgCreateInput & { id: string };
  repos: Prisma.RepoCreateManyInput[];
  services: Prisma.ServiceCreateManyInput[];
  facts: Prisma.FactCreateManyInput[];
  owners: Prisma.OwnerCreateManyInput[];
  dependencies: Prisma.DependencyCreateManyInput[];
  docs: Prisma.DocCreateManyInput[];
  workflows: Prisma.WorkflowCreateManyInput[];
}

export const serviceId = (orgId: string, slug: string) => `${orgId}.${slug}`;
export const repoId = (orgId: string, name: string) => `${orgId}/${name}`;

export function toRows(org: OrgInput, repos: RepoMetadata[], analysis: OrgAnalysis): OrgRows {
  const rows: OrgRows = {
    org: { id: org.id, name: org.name },
    repos: repos.map((r) => ({
      id: repoId(org.id, r.name),
      orgId: org.id,
      name: r.name,
      description: r.description,
      defaultBranch: r.defaultBranch,
    })),
    services: [],
    facts: [],
    owners: [],
    dependencies: [],
    docs: [],
    workflows: [],
  };
  // Every dependency row is checked against every published package (not just one per edge).
  const publisherOf = packagePublishers(
    analysis.services.map((s) => ({ id: s.slug, facts: s.facts })),
  );

  for (const s of analysis.services) {
    const id = serviceId(org.id, s.slug);
    const first = <K extends "language" | "framework">(kind: K) => {
      const f = s.facts.find((x) => x.kind === kind);
      return f && "value" in f ? f.value : null;
    };
    rows.services.push({
      id,
      orgId: org.id,
      repoId: repoId(org.id, s.repo),
      slug: s.slug,
      name: s.name,
      description: s.description,
      root: s.root,
      language: first("language"),
      framework: first("framework"),
    });

    const seenOwners = new Set<string>();
    for (const f of s.facts) {
      const { source, ...data } = f;
      rows.facts.push({
        serviceId: id,
        kind: f.kind,
        data,
        sourcePath: source.path,
        sourceLine: source.line ?? null,
      });
      if (f.kind === "owner" && !seenOwners.has(f.handle)) {
        seenOwners.add(f.handle);
        rows.owners.push({
          serviceId: id,
          handle: f.handle,
          type: f.ownerType,
          confidence: f.confidence,
          sourcePath: source.path,
          sourceLine: source.line ?? null,
        });
      } else if (f.kind === "dependency") {
        const published = publisherOf(f.ecosystem, f.name);
        const target = published === s.slug ? undefined : published;
        rows.dependencies.push({
          serviceId: id,
          name: f.name,
          version: f.version,
          ecosystem: f.ecosystem,
          scope: f.scope,
          internal: target !== undefined,
          targetServiceId: target ? serviceId(org.id, target) : null,
          sourcePath: source.path,
        });
      } else if (f.kind === "doc") {
        rows.docs.push({
          serviceId: id,
          title: f.title,
          path: f.path,
          excerpt: f.excerpt,
          sourcePath: source.path,
        });
      } else if (f.kind === "workflow") {
        rows.workflows.push({
          serviceId: id,
          name: f.name,
          path: f.path,
          triggers: f.triggers,
          jobs: f.jobs,
          sourcePath: source.path,
        });
      }
    }
    for (const w of s.warnings) {
      rows.facts.push({
        serviceId: id,
        kind: "warning",
        data: { message: w.message },
        sourcePath: w.source.path,
        sourceLine: w.source.line ?? null,
      });
    }
  }
  return rows;
}
