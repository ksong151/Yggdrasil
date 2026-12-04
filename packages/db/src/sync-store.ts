// Postgres side of the GitHub sync (spec 02): org mapping, fetched-file
// snapshots, the row write, and the job queue. The sync logic itself lives in
// apps/worker and talks to these through the SyncStore / SyncQueue interfaces.
import type { AnalyzerWarning } from "@catalog/shared";
import { slugify } from "@catalog/shared";
import type { Prisma } from "@prisma/client";
import { prisma } from "./client";
import { DEMO_ORG } from "./demo";
import type { OrgInput, OrgRows } from "./rows";
import { writeOrgRows } from "./write";

export interface SnapshotFile {
  sha: string;
  /** "" for files whose path is all the analyzers need. */
  content: string;
}

export interface StoredSnapshot {
  repo: string;
  etag: string | null;
  treeSha: string | null;
  /** FILE_RULES_VERSION these files were selected with. */
  rulesVersion: number;
  files: Record<string, SnapshotFile>;
  /** Fetch warnings, e.g. a skipped 2 MB README. */
  warnings: AnalyzerWarning[];
  /** ETag of the last workflow-runs response (spec 05); saved only through `ci`. */
  ciEtag: string | null;
}

/** A workflow run as stored in CiRun (same shape as @catalog/github's WorkflowRun). */
export interface CiRunInput {
  id: string;
  name: string;
  path: string;
  runNumber: number;
  status: string;
  conclusion: string | null;
  event: string;
  headSha: string;
  url: string | null;
  updatedAt: string;
}

/** A repo whose runs were fetched fresh this sync: its stored runs are replaced. */
export interface RepoCiRuns {
  repo: string;
  etag: string | null;
  /** null: keep the stored runs and only set the ETag (runs couldn't be fetched). */
  runs: CiRunInput[] | null;
}

export interface GitHubAccount {
  githubOrgId: string;
  login: string;
  installationId: string;
}

export interface SaveSyncInput {
  org: OrgInput;
  /** Every repo the installation can see now; `changed: false` ones are left as stored. */
  snapshots: (StoredSnapshot & { changed: boolean })[];
  rows: OrgRows;
  /** Hash of `rows`; when it matches the last sync, no catalog rows are written. */
  hash: string;
  /** Repos whose CI runs changed (spec 05); runs of repos not listed are kept. */
  ci: RepoCiRuns[];
}

export interface SyncStore {
  connectOrg(account: GitHubAccount): Promise<OrgInput>;
  loadSnapshots(orgId: string): Promise<StoredSnapshot[]>;
  saveSync(input: SaveSyncInput): Promise<{ wroteRows: boolean }>;
}

export interface SyncJobRow {
  id: string;
  installationId: string;
  reason: string;
  attempts: number;
}

export interface SyncQueue {
  /** Queue a sync unless one is already queued for this installation. */
  enqueue(installationId: string, reason: string): Promise<{ id: string; created: boolean }>;
  /**
   * Take the oldest queued job whose installation has no sync running, or null.
   * Two workers never get the same job; saveSync's org lock covers the rest.
   */
  claim(): Promise<SyncJobRow | null>;
  finish(id: string, error: string | null): Promise<void>;
}

/** Slugs a GitHub org never gets, so `pnpm seed` and a sync can't share an org. */
const RESERVED_SLUGS = new Set([DEMO_ORG.id]);

/** First free slug: the login, then `<login>-<githubOrgId>`, then a counter. */
async function freeSlug(login: string, githubOrgId: string): Promise<string> {
  const base = slugify(login) || "org";
  const candidates = [base, `${base}-${githubOrgId}`];
  for (let n = 2; n < 100; n++) candidates.push(`${base}-${githubOrgId}-${n}`);
  for (const id of candidates) {
    if (!RESERVED_SLUGS.has(id) && !(await prisma.org.findUnique({ where: { id } }))) return id;
  }
  throw new Error(`no free org slug for GitHub org ${githubOrgId}`);
}

/**
 * The org for a GitHub account, created on first sync. Matched by GitHub's numeric
 * id, never by login (decision 14). Its name follows the login on renames; its
 * slug (used in URLs) stays put.
 */
async function connectOrg(account: GitHubAccount): Promise<OrgInput> {
  const existing = await prisma.org.findUnique({ where: { githubOrgId: account.githubOrgId } });
  if (existing) {
    if (
      existing.githubInstallationId !== account.installationId ||
      existing.name !== account.login
    ) {
      await prisma.org.update({
        where: { id: existing.id },
        data: { githubInstallationId: account.installationId, name: account.login },
      });
    }
    return { id: existing.id, name: account.login };
  }
  const id = await freeSlug(account.login, account.githubOrgId);
  try {
    await prisma.org.create({
      data: {
        id,
        name: account.login,
        githubOrgId: account.githubOrgId,
        githubInstallationId: account.installationId,
      },
    });
  } catch (err) {
    // Another sync of the same account created it first.
    const raced = await prisma.org.findUnique({ where: { githubOrgId: account.githubOrgId } });
    if (!raced) throw err;
    return { id: raced.id, name: raced.name };
  }
  return { id, name: account.login };
}

async function loadSnapshots(orgId: string): Promise<StoredSnapshot[]> {
  const rows = await prisma.syncSnapshot.findMany({ where: { orgId }, orderBy: { repo: "asc" } });
  return rows.map((r) => ({
    repo: r.repo,
    etag: r.etag,
    treeSha: r.treeSha,
    rulesVersion: r.rulesVersion,
    files: r.files as unknown as Record<string, SnapshotFile>,
    warnings: r.warnings as unknown as AnalyzerWarning[],
    ciEtag: r.ciEtag,
  }));
}

async function replaceRuns(
  tx: Prisma.TransactionClient,
  orgId: string,
  repo: string,
  runs: CiRunInput[],
): Promise<void> {
  await tx.ciRun.deleteMany({ where: { orgId, repo } });
  await tx.ciRun.createMany({
    data: runs.map((r) => ({
      orgId,
      repo,
      workflowPath: r.path,
      workflowName: r.name,
      runId: r.id,
      runNumber: r.runNumber,
      status: r.status,
      conclusion: r.conclusion,
      event: r.event,
      headSha: r.headSha,
      url: r.url,
      updatedAt: new Date(r.updatedAt),
    })),
  });
}

async function saveSync({ org, snapshots, rows, hash, ci }: SaveSyncInput) {
  return prisma.$transaction(
    async (tx) => {
      // Serialize writes per org: overlapping syncs (two workers, or `pnpm sync`
      // next to `pnpm worker`) would otherwise interleave deletes and inserts.
      await tx.$queryRaw`SELECT id FROM "Org" WHERE id = ${org.id} FOR UPDATE`;
      const current = await tx.org.findUniqueOrThrow({ where: { id: org.id } });
      const present = snapshots.map((s) => s.repo);
      await tx.syncSnapshot.deleteMany({ where: { orgId: org.id, repo: { notIn: present } } });
      await tx.ciRun.deleteMany({ where: { orgId: org.id, repo: { notIn: present } } });
      for (const s of snapshots.filter((x) => x.changed)) {
        const data = {
          etag: s.etag,
          treeSha: s.treeSha,
          rulesVersion: s.rulesVersion,
          files: s.files as unknown as Prisma.InputJsonValue,
          warnings: s.warnings as unknown as Prisma.InputJsonValue,
        };
        await tx.syncSnapshot.upsert({
          where: { orgId_repo: { orgId: org.id, repo: s.repo } },
          create: { orgId: org.id, repo: s.repo, ...data },
          update: data,
        });
      }
      // CI runs change without any file changing, so they're written outside the hash.
      for (const c of ci) {
        if (c.runs) await replaceRuns(tx, org.id, c.repo, c.runs);
        await tx.syncSnapshot.updateMany({
          where: { orgId: org.id, repo: c.repo },
          data: { ciEtag: c.etag },
        });
      }
      const wroteRows = current.syncHash !== hash;
      if (wroteRows) await writeOrgRows(tx, rows);
      await tx.org.update({
        where: { id: org.id },
        data: { syncHash: hash, syncedAt: new Date() },
      });
      return { wroteRows };
    },
    { timeout: 60_000 },
  );
}

export const prismaSyncStore: SyncStore = { connectOrg, loadSnapshots, saveSync };

export async function enqueueSync(
  installationId: string,
  reason: string,
): Promise<{ id: string; created: boolean }> {
  const queued = await prisma.syncJob.findFirst({
    where: { installationId, status: "queued" },
    select: { id: true },
  });
  if (queued) return { id: queued.id, created: false };
  const job = await prisma.syncJob.create({
    data: { installationId, reason },
    select: { id: true },
  });
  return { id: job.id, created: true };
}

async function claimSyncJob(): Promise<SyncJobRow | null> {
  const rows = await prisma.$queryRaw<SyncJobRow[]>`
    UPDATE "SyncJob"
    SET status = 'running', "startedAt" = now(), attempts = attempts + 1
    WHERE id = (
      SELECT q.id FROM "SyncJob" q
      WHERE q.status = 'queued'
        AND NOT EXISTS (
          SELECT 1 FROM "SyncJob" r
          WHERE r."installationId" = q."installationId" AND r.status = 'running'
        )
      ORDER BY q."createdAt", q.id LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    RETURNING id, "installationId", reason, attempts`;
  return rows[0] ?? null;
}

async function finishSyncJob(id: string, error: string | null): Promise<void> {
  await prisma.syncJob.update({
    where: { id },
    data: { status: error ? "failed" : "done", error, finishedAt: new Date() },
  });
}

/**
 * Longer than any sync can take (GitHub rate-limit waits are capped at an hour),
 * so a job still running this long was left behind by a crashed worker.
 */
export const STALE_SYNC_JOB_MS = 2 * 60 * 60 * 1000;

/** Put jobs left "running" by a crashed worker back in the queue. */
export async function requeueStaleSyncJobs(olderThanMs: number): Promise<number> {
  const { count } = await prisma.syncJob.updateMany({
    where: { status: "running", startedAt: { lt: new Date(Date.now() - olderThanMs) } },
    data: { status: "queued" },
  });
  return count;
}

export const prismaSyncQueue: SyncQueue = {
  enqueue: enqueueSync,
  claim: claimSyncJob,
  finish: finishSyncJob,
};

/**
 * The App was uninstalled: forget the installation, so the org's sync endpoint
 * answers 409 and nothing polls it. Its catalog rows are kept (shown as last synced).
 */
export async function disconnectInstallation(installationId: string): Promise<number> {
  const { count } = await prisma.org.updateMany({
    where: { githubInstallationId: installationId },
    data: { githubInstallationId: null },
  });
  await prisma.syncJob.updateMany({
    where: { installationId, status: "queued" },
    data: { status: "failed", error: "installation removed", finishedAt: new Date() },
  });
  return count;
}

/** The installation that syncs `orgId`, or null if it isn't connected to GitHub. */
export async function orgInstallationId(orgId: string): Promise<string | null> {
  const org = await prisma.org.findUnique({
    where: { id: orgId },
    select: { githubInstallationId: true },
  });
  return org?.githubInstallationId ?? null;
}
