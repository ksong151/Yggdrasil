// Read-side queries used by API routes and pages. Return API DTOs.
import type { Prisma } from "@prisma/client";
import { blastRadius, ciBadge, runState } from "@catalog/shared";
import type {
  CiWorkflow,
  Facets,
  Graph,
  ServiceDetail,
  ServiceListItem,
  ServiceList,
  ServicesQuery,
  SourceDto,
} from "@catalog/shared";
import { prisma } from "./client";

export const PAGE_SIZE = 20;

interface FactRow {
  kind: string;
  data: unknown;
  sourcePath: string;
  sourceLine: number | null;
}

/** Warning facts -> ServiceDetail warnings, ordered by file then line. */
export function toWarnings(repo: string, facts: readonly FactRow[]): ServiceDetail["warnings"] {
  return facts
    .filter((f) => f.kind === "warning")
    .map((f) => {
      const message = (f.data as { message?: unknown } | null)?.message;
      return {
        message: typeof message === "string" && message ? message : "unreadable file",
        source: { repo, path: f.sourcePath, line: f.sourceLine },
      };
    })
    .sort(
      (a, b) =>
        (a.source.path < b.source.path ? -1 : a.source.path > b.source.path ? 1 : 0) ||
        (a.source.line ?? 0) - (b.source.line ?? 0),
    );
}

interface WorkflowRow {
  name: string;
  path: string;
  triggers: string[];
  jobs: string[];
  sourcePath: string;
}

interface CiRunRow {
  repo: string;
  workflowPath: string;
  runNumber: number;
  status: string;
  conclusion: string | null;
  headSha: string;
  url: string | null;
  updatedAt: Date;
}

/** A service's workflows joined to their latest runs by repo + workflow file, by path. */
export function toCi(
  repo: string,
  workflows: readonly WorkflowRow[],
  runs: readonly CiRunRow[],
): CiWorkflow[] {
  const byPath = new Map(runs.filter((r) => r.repo === repo).map((r) => [r.workflowPath, r]));
  return [...workflows]
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .map((w) => {
      const run = byPath.get(w.path);
      return {
        name: w.name,
        path: w.path,
        triggers: w.triggers,
        jobs: w.jobs,
        source: { repo, path: w.sourcePath, line: null },
        run: run
          ? {
              state: runState(run.status, run.conclusion),
              status: run.status,
              conclusion: run.conclusion,
              url: run.url,
              runNumber: run.runNumber,
              headSha: run.headSha,
              updatedAt: run.updatedAt.toISOString(),
            }
          : null,
      };
    });
}

export async function isMember(userId: string, orgId: string): Promise<boolean> {
  const m = await prisma.membership.findUnique({ where: { userId_orgId: { userId, orgId } } });
  return m !== null;
}

/** True when Postgres answers a trivial query (for health checks). */
export async function dbHealthy(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

/** The user's stored email, or null if no such user. GitHub users have no email stored. */
export async function findUser(userId: string): Promise<{ email: string | null } | null> {
  return prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
}

export async function orgExists(orgId: string): Promise<boolean> {
  return (await prisma.org.count({ where: { id: orgId } })) > 0;
}

/** When the org was last synced from GitHub, and whether it can be synced now (spec 06). */
export async function orgSyncStatus(
  orgId: string,
): Promise<{ syncedAt: Date | null; connected: boolean }> {
  const org = await prisma.org.findUnique({
    where: { id: orgId },
    select: { syncedAt: true, githubInstallationId: true },
  });
  return { syncedAt: org?.syncedAt ?? null, connected: Boolean(org?.githubInstallationId) };
}

export async function firstOrgFor(userId: string): Promise<string | null> {
  const m = await prisma.membership.findFirst({ where: { userId }, orderBy: { orgId: "asc" } });
  return m?.orgId ?? null;
}

/** Case-insensitive search (ILIKE) over name, description and owner handles. */
export function servicesWhere(orgId: string, query: ServicesQuery): Prisma.ServiceWhereInput {
  const and: Prisma.ServiceWhereInput[] = [];
  if (query.q) {
    and.push({
      OR: [
        { name: { contains: query.q, mode: "insensitive" } },
        { description: { contains: query.q, mode: "insensitive" } },
        { owners: { some: { handle: { contains: query.q, mode: "insensitive" } } } },
      ],
    });
  }
  if (query.owner) and.push({ owners: { some: { handle: query.owner } } });
  if (query.language) and.push({ language: query.language });
  return { orgId, AND: and };
}

const LIST_INCLUDE = {
  repo: { select: { name: true } },
  owners: { orderBy: { handle: "asc" } },
  workflows: true,
} satisfies Prisma.ServiceInclude;

type ListRow = Prisma.ServiceGetPayload<{ include: typeof LIST_INCLUDE }>;

/** Catalog rows with their CI badge (latest runs of the workflows covering each service). */
async function toListItems(orgId: string, rows: ListRow[]): Promise<ServiceListItem[]> {
  const runs = await prisma.ciRun.findMany({
    where: { orgId, repo: { in: [...new Set(rows.map((s) => s.repo.name))] } },
  });
  return rows.map((s) => ({
    id: s.id,
    name: s.name,
    description: s.description,
    repo: s.repo.name,
    language: s.language,
    framework: s.framework,
    owners: s.owners.map((o) => o.handle),
    ci: ciBadge(toCi(s.repo.name, s.workflows, runs).map((w) => w.run?.state ?? null)),
  }));
}

/** Items whose CI badge is `ci` ("none": no badge). */
export function filterByCi<T extends { ci: ServiceListItem["ci"] }>(
  items: readonly T[],
  ci: NonNullable<ServicesQuery["ci"]>,
): T[] {
  return items.filter((i) => (ci === "none" ? i.ci === null : i.ci === ci));
}

export async function listServices(orgId: string, query: ServicesQuery): Promise<ServiceList> {
  const where = servicesWhere(orgId, query);
  const orderBy = [
    { name: "asc" },
    { id: "asc" },
  ] satisfies Prisma.ServiceOrderByWithRelationInput[];
  const page = { page: query.page, pageSize: PAGE_SIZE };
  if (query.ci) {
    // The badge comes from a join without a foreign key, so filter after loading.
    // Fine at this scale (orgs of 5-20 teams; spec 06).
    const rows = await prisma.service.findMany({ where, orderBy, include: LIST_INCLUDE });
    const items = filterByCi(await toListItems(orgId, rows), query.ci);
    const from = (query.page - 1) * PAGE_SIZE;
    return { ...page, total: items.length, items: items.slice(from, from + PAGE_SIZE) };
  }
  const [total, rows] = await Promise.all([
    prisma.service.count({ where }),
    prisma.service.findMany({
      where,
      orderBy,
      skip: (query.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: LIST_INCLUDE,
    }),
  ]);
  return { ...page, total, items: await toListItems(orgId, rows) };
}

export async function listFacets(orgId: string): Promise<Facets> {
  const [owners, languages] = await Promise.all([
    prisma.owner.findMany({
      where: { service: { orgId } },
      distinct: ["handle"],
      select: { handle: true },
      orderBy: { handle: "asc" },
    }),
    prisma.service.findMany({
      where: { orgId, language: { not: null } },
      distinct: ["language"],
      select: { language: true },
      orderBy: { language: "asc" },
    }),
  ]);
  return {
    owners: owners.map((o) => o.handle),
    languages: languages.flatMap((l) => (l.language ? [l.language] : [])),
  };
}

export async function getService(id: string): Promise<ServiceDetail | null> {
  const s = await prisma.service.findUnique({
    where: { id },
    include: {
      repo: true,
      owners: { orderBy: [{ confidence: "asc" }, { handle: "asc" }] },
      docs: { orderBy: { id: "asc" } },
      workflows: true,
      facts: {
        where: { kind: "warning" },
        orderBy: [{ sourcePath: "asc" }, { sourceLine: "asc" }],
      },
      dependencies: {
        include: { target: { select: { id: true, name: true } } },
        orderBy: [{ internal: "desc" }, { scope: "desc" }, { name: "asc" }],
      },
      dependents: {
        where: { internal: true },
        include: {
          service: {
            select: { id: true, name: true, orgId: true, repo: { select: { name: true } } },
          },
        },
        orderBy: { service: { name: "asc" } },
      },
    },
  });
  if (!s) return null;
  const repo = s.repo.name;
  const src = (path: string, line: number | null = null): SourceDto => ({ repo, path, line });

  const dependents = new Map<string, ServiceDetail["dependents"][number]>();
  for (const d of s.dependents) {
    // Defense in depth: targets are only ever set within one org, but never show another org's service.
    if (d.service.orgId !== s.orgId) continue;
    if (!dependents.has(d.service.id)) {
      dependents.set(d.service.id, {
        id: d.service.id,
        name: d.service.name,
        dependency: d.name,
        source: { repo: d.service.repo.name, path: d.sourcePath, line: null },
      });
    }
  }
  const warnings = toWarnings(repo, s.facts);
  const [runs, edges, orgServices] = await Promise.all([
    s.workflows.length ? prisma.ciRun.findMany({ where: { orgId: s.orgId, repo } }) : [],
    prisma.dependency.findMany({
      where: { internal: true, targetServiceId: { not: null }, service: { orgId: s.orgId } },
      select: { serviceId: true, targetServiceId: true },
    }),
    prisma.service.findMany({ where: { orgId: s.orgId }, select: { id: true, name: true } }),
  ]);
  const names = new Map(orgServices.map((o) => [o.id, o.name]));
  const detail: Omit<ServiceDetail, "sources"> = {
    id: s.id,
    orgId: s.orgId,
    name: s.name,
    description: s.description,
    repo,
    root: s.root,
    language: s.language,
    framework: s.framework,
    owners: s.owners.map((o) => ({
      handle: o.handle,
      type: o.type,
      confidence: o.confidence === "high" ? "high" : "low",
      source: src(o.sourcePath, o.sourceLine),
    })),
    dependencies: s.dependencies.map((d) => ({
      name: d.name,
      version: d.version,
      ecosystem: d.ecosystem,
      scope: d.scope,
      internal: d.internal,
      service: d.target,
      source: src(d.sourcePath),
    })),
    dependents: [...dependents.values()],
    // Only edges between services of this org (targets never cross orgs; defense in depth).
    blastRadius: blastRadius(
      s.id,
      edges.flatMap((e) =>
        e.targetServiceId && names.has(e.targetServiceId)
          ? [{ from: e.serviceId, to: e.targetServiceId }]
          : [],
      ),
      names,
    ),
    docs: s.docs.map((d) => ({
      title: d.title,
      path: d.path,
      excerpt: d.excerpt,
      source: src(d.sourcePath),
    })),
    ci: toCi(repo, s.workflows, runs),
    warnings,
  };
  const paths = new Set([
    ...detail.owners.map((o) => o.source.path),
    ...detail.dependencies.map((d) => d.source.path),
    ...detail.docs.map((d) => d.source.path),
    ...detail.ci.map((w) => w.source.path),
  ]);
  return { ...detail, sources: [...paths].sort().map((p) => src(p)) };
}

interface GraphServiceRow {
  id: string;
  name: string;
  language: string | null;
  owners: { handle: string; confidence: string }[];
  dependencies: { internal: boolean; targetServiceId: string | null }[];
}

/** Nodes for every service; edges only for internal dependencies on another service in the set. */
export function toGraph(services: readonly GraphServiceRow[]): Graph {
  const ids = new Set(services.map((s) => s.id));
  const edges = new Map<string, Graph["edges"][number]>();
  for (const s of services) {
    for (const d of s.dependencies) {
      const t = d.targetServiceId;
      if (!d.internal || !t || t === s.id || !ids.has(t)) continue;
      edges.set(`${s.id}->${t}`, { id: `${s.id}->${t}`, source: s.id, target: t });
    }
  }
  return {
    nodes: services.map((s) => ({
      id: s.id,
      name: s.name,
      language: s.language,
      owners: s.owners.filter((o) => o.confidence === "high").map((o) => o.handle),
    })),
    edges: [...edges.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
  };
}

export async function getGraph(orgId: string): Promise<Graph> {
  const services = await prisma.service.findMany({
    where: { orgId },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    include: { owners: { orderBy: { handle: "asc" } }, dependencies: true },
  });
  return toGraph(services);
}
