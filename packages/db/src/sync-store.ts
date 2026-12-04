// Postgres side of the GitHub sync (spec 02): org mapping, fetched-file
// snapshots, the row write, and the job queue. The sync logic itself lives in
// apps/worker and talks to these through the SyncStore / SyncQueue interfaces.
import type { AnalyzerWarning } from "@catalog/shared";
import { slugify } from "@catalog/shared";
import type { Prisma } from "@prisma/client";
import { prisma } from "./client";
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
  files: Record<string, SnapshotFile>;
  /** Fetch warnings, e.g. a skipped 2 MB README. */
  warnings: AnalyzerWarning[];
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
  /** Take the oldest queued job, or null. Safe with several workers. */
  claim(): Promise<SyncJobRow | null>;
  finish(id: string, error: string | null): Promise<void>;
}

/**
 * The org for a GitHub account, created on first sync. Matched by GitHub's numeric
 * id, never by login. A new org gets the login as its slug unless that slug is
 * already taken (e.g. by the fixture org), then `<slug>-<githubOrgId>`.
 */
async function connectOrg(account: GitHubAccount): Promise<OrgInput> {
  const existing = await prisma.org.findUnique({ where: { githubOrgId: account.githubOrgId } });
  if (existing) {
    if (existing.githubInstallationId !== account.installationId) {
      await prisma.org.update({
        where: { id: existing.id },
        data: { githubInstallationId: account.installationId },
      });
    }
    return { id: existing.id, name: existing.name };
  }
  const base = slugify(account.login) || "org";
  const taken = await prisma.org.findUnique({ where: { id: base } });
  const id = taken ? `${base}-${account.githubOrgId}` : base;
  await prisma.org.create({
    data: {
      id,
      name: account.login,
      githubOrgId: account.githubOrgId,
      githubInstallationId: account.installationId,
    },
  });
  return { id, name: account.login };
}

async function loadSnapshots(orgId: string): Promise<StoredSnapshot[]> {
  const rows = await prisma.syncSnapshot.findMany({ where: { orgId }, orderBy: { repo: "asc" } });
  return rows.map((r) => ({
    repo: r.repo,
    etag: r.etag,
    treeSha: r.treeSha,
    files: r.files as unknown as Record<string, SnapshotFile>,
    warnings: r.warnings as unknown as AnalyzerWarning[],
  }));
}

async function saveSync({ org, snapshots, rows, hash }: SaveSyncInput) {
  return prisma.$transaction(
    async (tx) => {
      const current = await tx.org.findUniqueOrThrow({ where: { id: org.id } });
      await tx.syncSnapshot.deleteMany({
        where: { orgId: org.id, repo: { notIn: snapshots.map((s) => s.repo) } },
      });
      for (const s of snapshots.filter((x) => x.changed)) {
        const data = {
          etag: s.etag,
          treeSha: s.treeSha,
          files: s.files as unknown as Prisma.InputJsonValue,
          warnings: s.warnings as unknown as Prisma.InputJsonValue,
        };
        await tx.syncSnapshot.upsert({
          where: { orgId_repo: { orgId: org.id, repo: s.repo } },
          create: { orgId: org.id, repo: s.repo, ...data },
          update: data,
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
      SELECT id FROM "SyncJob" WHERE status = 'queued'
      ORDER BY "createdAt", id LIMIT 1 FOR UPDATE SKIP LOCKED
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

/** The installation that syncs `orgId`, or null if it isn't connected to GitHub. */
export async function orgInstallationId(orgId: string): Promise<string | null> {
  const org = await prisma.org.findUnique({
    where: { id: orgId },
    select: { githubInstallationId: true },
  });
  return org?.githubInstallationId ?? null;
}
