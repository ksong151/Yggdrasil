// Which repo files the analyzers need, so a sync can fetch only those (spec 02).
// Kept next to the analyzers: relevant.test.ts proves that analyzing only these
// files gives exactly the same result as analyzing every file.
import { CODEOWNERS_PATHS } from "./owners";
import { MANIFEST_FILES } from "./manifests";
import { isSkippedPath } from "./paths";
import { EXTENSIONS } from "./stack";
import { isWorkflowPath } from "./workflows";

/**
 * - "content": an analyzer reads the file's text (CODEOWNERS, manifests, Markdown,
 *   workflow files).
 * - "path": only the path matters (source files counted for the language, tsconfig.json).
 * - null: no analyzer looks at it.
 */
export type FileNeed = "content" | "path" | null;

/**
 * Bump whenever fileNeed's rules change. Stored with each sync snapshot, so a
 * repo synced under older rules is refetched in full instead of answering 304
 * forever without the newly needed files.
 */
export const FILE_RULES_VERSION = 2;

export function fileNeed(path: string): FileNeed {
  if (CODEOWNERS_PATHS.includes(path)) return "content";
  const file = path.split("/").pop() ?? "";
  if (path === "pnpm-workspace.yaml" || isWorkflowPath(path)) return "content";
  if (isSkippedPath(path)) return null;
  if ((MANIFEST_FILES as readonly string[]).includes(file)) return "content";
  if (/\.mdx?$/i.test(file)) return "content";
  if (file === "tsconfig.json") return "path";
  // Same extension rule as the stack analyzer's language count.
  return EXTENSIONS.has(path.split(".").pop() ?? "") ? "path" : null;
}
