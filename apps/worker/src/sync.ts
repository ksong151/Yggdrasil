// One sync of a GitHub App installation: list repos, fetch relevant files,
// run the same pipeline as `pnpm seed` (analyzeOrg + toRows), and write rows.
import { createHash } from "node:crypto";
import { analyzeOrg, type RepoSnapshot } from "@catalog/analyzers";
import type { RepoCiRuns, StoredSnapshot, SyncStore } from "@catalog/db";
import { toRows } from "@catalog/db/rows";
import type { GitHubApp } from "@catalog/github";
import { fetchCi } from "./fetch-ci";
import { fetchRepo } from "./fetch-repo";
import { byCodePoint } from "./order";

export interface SyncDeps {
  github: Pick<
    GitHubApp,
    "getInstallation" | "listRepos" | "getTree" | "getBlob" | "listWorkflowRuns"
  >;
  store: SyncStore;
}

export interface SyncSummary {
  orgId: string;
  repos: number;
  /** Repos GitHub answered 304 for (no files fetched). */
  unchanged: number;
  failed: { repo: string; error: string }[];
  services: number;
  /** False when nothing changed, so no catalog rows were rewritten. */
  wroteRows: boolean;
  /** Repos whose CI runs were rewritten, and whose runs couldn't be fetched (spec 05). */
  ci: { updated: number; unavailable: number };
}

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

const toFiles = (s: StoredSnapshot | undefined): Record<string, string> =>
  Object.fromEntries(Object.entries(s?.files ?? {}).map(([p, f]) => [p, f.content]));

export async function syncInstallation(
  { github, store }: SyncDeps,
  installationId: string,
): Promise<SyncSummary> {
  const installation = await github.getInstallation(installationId);
  const org = await store.connectOrg({
    githubOrgId: installation.account.id,
    login: installation.account.login,
    installationId,
  });
  const repos = (await github.listRepos(installationId)).sort((a, b) =>
    byCodePoint(a.name, b.name),
  );
  const previous = new Map((await store.loadSnapshots(org.id)).map((s) => [s.repo, s]));

  const snapshots: (StoredSnapshot & { changed: boolean })[] = [];
  const inputs: RepoSnapshot[] = [];
  const failed: SyncSummary["failed"] = [];
  const ci: RepoCiRuns[] = [];
  let unchanged = 0;
  let ciUnavailable = 0;

  // One repo at a time keeps us well inside GitHub's secondary rate limits.
  for (const repo of repos) {
    const metadata = {
      name: repo.name,
      description: repo.description,
      defaultBranch: repo.defaultBranch,
    };
    const prev = previous.get(repo.name);
    try {
      const { snapshot, changed } = await fetchRepo(github, installationId, repo, prev);
      if (!changed) unchanged++;
      snapshots.push({ ...snapshot, changed });
      const runs = await fetchCi(github, installationId, repo, snapshot, changed, prev);
      if (runs.kind === "fetched") ci.push(runs.update);
      if (runs.kind === "unavailable") {
        ciUnavailable++;
        if (runs.update) ci.push(runs.update);
      }
      inputs.push({
        metadata,
        files: toFiles(snapshot),
        // A CI warning is shown with the repo's services but never stored in its snapshot.
        warnings:
          runs.kind === "unavailable" ? [...snapshot.warnings, runs.warning] : snapshot.warnings,
      });
    } catch (err) {
      // A failing repo never blocks the others; it keeps its last good files, if any.
      const error = errorMessage(err);
      failed.push({ repo: repo.name, error });
      if (prev) snapshots.push({ ...prev, changed: false });
      inputs.push({
        metadata,
        files: toFiles(prev),
        warnings: [
          ...(prev?.warnings ?? []),
          {
            source: { repo: repo.name, path: "" },
            message: `sync failed (${error}); ${prev ? "showing the last synced files" : "no files synced yet"}`,
          },
        ],
      });
    }
  }

  const analysis = analyzeOrg(inputs);
  const rows = toRows(
    org,
    inputs.map((i) => i.metadata),
    analysis,
  );
  const hash = createHash("sha256").update(JSON.stringify(rows)).digest("hex");
  const { wroteRows } = await store.saveSync({ org, snapshots, rows, hash, ci });
  return {
    orgId: org.id,
    repos: repos.length,
    unchanged,
    failed,
    services: rows.services.length,
    wroteRows,
    ci: { updated: ci.filter((c) => c.runs !== null).length, unavailable: ciUnavailable },
  };
}
