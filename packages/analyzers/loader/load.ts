// Filesystem loader for fixture repos. Not an analyzer: it does I/O so that
// analyzers never have to. Used by the seed script and by tests.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { z } from "zod";
import type { RepoSnapshot } from "../src/discovery";
import path from "node:path";

const RepoMetadataSchema = z.object({
  name: z.string().min(1),
  description: z.string(),
  defaultBranch: z.string().min(1),
});
export type RepoMetadata = z.infer<typeof RepoMetadataSchema>;

/** A repo on disk: metadata.json plus every other file (repo-relative paths). */
export type LoadedRepo = RepoSnapshot;

const SKIP_DIRS = new Set([".git"]);

function walk(dir: string, base: string, out: Record<string, string>): void {
  for (const entry of readdirSync(dir).sort()) {
    const full = path.join(dir, entry);
    const rel = path.posix.join(base, entry);
    if (statSync(full).isDirectory()) {
      if (!SKIP_DIRS.has(entry)) walk(full, rel, out);
    } else if (rel !== "metadata.json") {
      out[rel] = readFileSync(full, "utf8");
    }
  }
}

export function loadRepo(repoDir: string): LoadedRepo {
  const metadata = RepoMetadataSchema.parse(
    JSON.parse(readFileSync(path.join(repoDir, "metadata.json"), "utf8")),
  );
  const files: Record<string, string> = {};
  walk(repoDir, "", files);
  return { metadata, files };
}

/** Load every repo directory (one with a metadata.json) under an org folder. */
export function loadOrg(orgDir: string): LoadedRepo[] {
  return readdirSync(orgDir)
    .sort()
    .map((name) => path.join(orgDir, name))
    .filter((dir) => statSync(dir).isDirectory() && existsSync(path.join(dir, "metadata.json")))
    .map(loadRepo);
}
