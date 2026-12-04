// Latest GitHub Actions run per workflow file for one repo (spec 05). Live
// state, so it lives in the worker, not in an analyzer. One conditional request
// per repo that has workflow files; a 304 costs nothing.
import { isWorkflowPath } from "@catalog/analyzers";
import type { RepoCiRuns, StoredSnapshot } from "@catalog/db";
import { GitHubError, type GitHubApp, type RepoInfo, type WorkflowRun } from "@catalog/github";
import type { AnalyzerWarning } from "@catalog/shared";
import { byCodePoint } from "./order";

export const ACTIONS_PERMISSION_WARNING =
  "CI status unavailable: the GitHub App needs the Actions: Read permission";

export type CiOutcome =
  /** Runs fetched (or cleared): replace the repo's stored runs with `update`. */
  | { kind: "fetched"; update: RepoCiRuns }
  /** 304, or no workflows now and none before: keep what's stored. */
  | { kind: "unchanged" }
  /**
   * 403 or another error: keep the stored runs and warn. `update` (runs: null)
   * clears the ETag when the files changed, so the next sync re-filters the runs.
   */
  | { kind: "unavailable"; warning: AnalyzerWarning; update: RepoCiRuns | null };

/**
 * `branch=` matches a run's head branch, so a pull request *from* a branch named
 * like the default branch (e.g. a fork's main) still shows up; those runs say
 * nothing about the default branch itself.
 */
const PULL_REQUEST_EVENTS = new Set(["pull_request", "pull_request_target"]);

/** The non-PR run with the highest run_number for each workflow file in `paths`, by path. */
export function latestRuns(
  runs: readonly WorkflowRun[],
  paths: ReadonlySet<string>,
): WorkflowRun[] {
  const latest = new Map<string, WorkflowRun>();
  for (const run of runs) {
    if (!paths.has(run.path) || PULL_REQUEST_EVENTS.has(run.event)) continue;
    const seen = latest.get(run.path);
    if (!seen || run.runNumber > seen.runNumber) latest.set(run.path, run);
  }
  return [...latest.values()].sort((a, b) => byCodePoint(a.path, b.path));
}

export async function fetchCi(
  github: Pick<GitHubApp, "listWorkflowRuns">,
  installationId: string,
  repo: RepoInfo,
  snapshot: StoredSnapshot,
  /** The repo's files changed this sync: refetch even if the runs ETag still matches. */
  filesChanged: boolean,
  prev: StoredSnapshot | undefined,
): Promise<CiOutcome> {
  const paths = new Set(Object.keys(snapshot.files).filter(isWorkflowPath));
  if (paths.size === 0) {
    // Workflows deleted since the last sync: drop their runs (once).
    const had = prev && (prev.ciEtag !== null || Object.keys(prev.files).some(isWorkflowPath));
    return had
      ? { kind: "fetched", update: { repo: repo.name, etag: null, runs: [] } }
      : { kind: "unchanged" };
  }
  try {
    // A changed workflow list must re-filter the runs, so skip the ETag then.
    const etag = filesChanged ? null : prev?.ciEtag;
    const result = await github.listWorkflowRuns(installationId, repo, repo.defaultBranch, etag);
    if (result.notModified) return { kind: "unchanged" };
    return {
      kind: "fetched",
      update: { repo: repo.name, etag: result.etag, runs: latestRuns(result.runs, paths) },
    };
  } catch (err) {
    const message =
      err instanceof GitHubError && err.status === 403
        ? ACTIONS_PERMISSION_WARNING
        : `couldn't fetch CI runs: ${err instanceof Error ? err.message : String(err)}`;
    return {
      kind: "unavailable",
      warning: { source: { repo: repo.name, path: "" }, message },
      update: filesChanged ? { repo: repo.name, etag: null, runs: null } : null,
    };
  }
}
