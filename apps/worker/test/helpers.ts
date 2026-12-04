// Test doubles: a fake GitHub serving the acme fixture repos, and in-memory
// versions of the Postgres sync store and queue (same contracts as packages/db).
import path from "node:path";
import { fileURLToPath } from "node:url";
import { slugify } from "@catalog/shared";
import { loadOrg } from "@catalog/analyzers/load";
import type { OrgRows } from "@catalog/db/rows";
import type {
  CiRunInput,
  SaveSyncInput,
  StoredSnapshot,
  SyncJobRow,
  SyncQueue,
  SyncStore,
} from "@catalog/db";
import { GitHubApp } from "@catalog/github";
import { FAKE_BASE_URL, FakeGitHub, testKeyPair } from "@catalog/github/testing";

export const FIXTURES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../fixtures/orgs/acme",
);
export const INSTALLATION_ID = "7";
export const ACME_GITHUB_ID = "900";
const keys = testKeyPair();

export function acmeOnFakeGitHub() {
  let clock = Date.parse("2026-12-04T12:00:00Z");
  const sleeps: number[] = [];
  const repos = loadOrg(FIXTURES).map((r) => ({ ...r.metadata, files: { ...r.files } }));
  const fake = new FakeGitHub({
    appId: "42",
    publicKey: keys.publicKey,
    installations: [{ id: 7, account: { id: 900, login: "acme" }, repos }],
    now: () => clock,
  });
  const github = new GitHubApp({
    appId: "42",
    privateKey: keys.privateKey,
    baseUrl: FAKE_BASE_URL,
    fetch: fake.fetch,
    now: () => clock,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
  });
  return {
    fake,
    github,
    sleeps,
    now: () => clock,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

export class MemoryStore implements SyncStore {
  orgs = new Map<string, { id: string; name: string; installationId: string; hash?: string }>();
  snapshots = new Map<string, Map<string, StoredSnapshot>>();
  rows = new Map<string, OrgRows>();
  /** orgId -> repo -> latest runs, like the CiRun table. */
  ciRuns = new Map<string, Map<string, CiRunInput[]>>();
  writes = 0;

  async connectOrg(a: { githubOrgId: string; login: string; installationId: string }) {
    const existing = this.orgs.get(a.githubOrgId);
    if (existing) return { id: existing.id, name: existing.name };
    const org = { id: slugify(a.login), name: a.login, installationId: a.installationId };
    this.orgs.set(a.githubOrgId, org);
    return { id: org.id, name: org.name };
  }

  async loadSnapshots(orgId: string) {
    return structuredClone([...(this.snapshots.get(orgId)?.values() ?? [])]);
  }

  async saveSync({ org, snapshots, rows, hash, ci }: SaveSyncInput) {
    const stored = this.snapshots.get(org.id) ?? new Map<string, StoredSnapshot>();
    const runs = this.ciRuns.get(org.id) ?? new Map<string, CiRunInput[]>();
    for (const name of [...stored.keys()])
      if (!snapshots.some((s) => s.repo === name)) stored.delete(name);
    for (const name of [...runs.keys()])
      if (!snapshots.some((s) => s.repo === name)) runs.delete(name);
    for (const { changed, ...s } of snapshots) if (changed) stored.set(s.repo, structuredClone(s));
    for (const c of ci) {
      if (c.runs) runs.set(c.repo, structuredClone(c.runs));
      const snapshot = stored.get(c.repo);
      if (snapshot) snapshot.ciEtag = c.etag;
    }
    this.snapshots.set(org.id, stored);
    this.ciRuns.set(org.id, runs);
    const meta = [...this.orgs.values()].find((o) => o.id === org.id)!;
    const wroteRows = meta.hash !== hash;
    if (wroteRows) {
      this.rows.set(org.id, structuredClone(rows));
      this.writes++;
    }
    meta.hash = hash;
    return { wroteRows };
  }
}

export class MemoryQueue implements SyncQueue {
  jobs: (SyncJobRow & { status: string; error: string | null })[] = [];
  private n = 0;

  async enqueue(installationId: string, reason: string) {
    const queued = this.jobs.find(
      (j) => j.installationId === installationId && j.status === "queued",
    );
    if (queued) return { id: queued.id, created: false };
    const job = {
      id: `job${++this.n}`,
      installationId,
      reason,
      attempts: 0,
      status: "queued",
      error: null,
    };
    this.jobs.push(job);
    return { id: job.id, created: true };
  }

  async claim() {
    const job = this.jobs.find((j) => j.status === "queued");
    if (!job) return null;
    job.status = "running";
    job.attempts++;
    return {
      id: job.id,
      installationId: job.installationId,
      reason: job.reason,
      attempts: job.attempts,
    };
  }

  async finish(id: string, error: string | null) {
    const job = this.jobs.find((j) => j.id === id)!;
    job.status = error ? "failed" : "done";
    job.error = error;
  }
}
