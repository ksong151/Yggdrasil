/** Join a service root ("" = repo root) and a relative path. */
export function joinRoot(root: string, rel: string): string {
  return root ? `${root}/${rel}` : rel;
}

/** True when `path` is inside `root` ("" contains everything). */
export function isUnder(root: string, path: string): boolean {
  return root === "" || path === root || path.startsWith(`${root}/`);
}

/** Folders whose contents are dependencies or build output, never docs or source. */
const SKIPPED_SEGMENTS = new Set([
  "node_modules",
  "dist",
  "build",
  "out",
  ".next",
  "coverage",
  "vendor",
  "generated",
  "__generated__",
  ".venv",
  "venv",
  "__pycache__",
  "target",
]);

export function isSkippedPath(path: string): boolean {
  return path.split("/").some((segment) => SKIPPED_SEGMENTS.has(segment));
}

/** Locale-independent string order, so output never depends on the machine. */
export const byCodePoint = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Files under `root`, excluding skipped folders, sorted. */
export function filesUnder(files: Readonly<Record<string, string>>, root: string): string[] {
  return Object.keys(files)
    .filter((p) => isUnder(root, p) && !isSkippedPath(p.slice(root ? root.length + 1 : 0)))
    .sort(byCodePoint);
}
