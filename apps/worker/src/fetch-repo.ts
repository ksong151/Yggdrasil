// Fetch one repo's analyzer-relevant files from GitHub, reusing the last
// snapshot where possible: a 304 on the tree costs nothing, and blobs whose sha
// hasn't changed are never downloaded again.
import { FILE_RULES_VERSION, fileNeed } from "@catalog/analyzers";
import type { SnapshotFile, StoredSnapshot } from "@catalog/db";
import type { GitHubApp, RepoInfo } from "@catalog/github";
import type { AnalyzerWarning } from "@catalog/shared";

/** Larger files are skipped with a warning (spec 02, requirement 2). */
export const MAX_FILE_BYTES = 1024 * 1024;

export interface FetchedRepo {
  snapshot: StoredSnapshot;
  /** False when GitHub answered 304 and the stored snapshot was reused as-is. */
  changed: boolean;
}

export async function fetchRepo(
  github: Pick<GitHubApp, "getTree" | "getBlob">,
  installationId: string,
  repo: RepoInfo,
  prev: StoredSnapshot | undefined,
): Promise<FetchedRepo> {
  // A snapshot taken under older fileNeed rules may lack files we now need: refetch fully.
  const reusable = prev?.rulesVersion === FILE_RULES_VERSION ? prev : undefined;
  const tree = await github.getTree(installationId, repo, repo.defaultBranch, reusable?.etag);
  if (tree.notModified) {
    if (!reusable) throw new Error("GitHub answered 304 for a repo with no stored snapshot");
    return { snapshot: reusable, changed: false };
  }

  const known = new Map<string, string>();
  for (const f of Object.values(prev?.files ?? {})) if (f.content) known.set(f.sha, f.content);

  const files: Record<string, SnapshotFile> = {};
  const warnings: AnalyzerWarning[] = [];
  if (tree.truncated) {
    warnings.push({
      source: { repo: repo.name, path: "" },
      message: "GitHub truncated this repo's file list (too many files); some files weren't read",
    });
  }
  for (const entry of tree.entries) {
    const need = fileNeed(entry.path);
    if (!need) continue;
    if (need === "path") {
      files[entry.path] = { sha: entry.sha, content: "" };
    } else if (entry.size > MAX_FILE_BYTES) {
      const mb = (entry.size / (1024 * 1024)).toFixed(1);
      warnings.push({
        source: { repo: repo.name, path: entry.path },
        message: `skipped: file is ${mb} MB, over the 1 MB limit`,
      });
    } else {
      const content =
        known.get(entry.sha) ?? (await github.getBlob(installationId, repo, entry.sha));
      files[entry.path] = { sha: entry.sha, content };
    }
  }
  return {
    snapshot: {
      repo: repo.name,
      etag: tree.etag,
      treeSha: tree.sha,
      rulesVersion: FILE_RULES_VERSION,
      files,
      warnings,
      ciEtag: prev?.ciEtag ?? null,
    },
    changed: true,
  };
}
