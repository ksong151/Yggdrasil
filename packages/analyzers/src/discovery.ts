// Service discovery: a repo is one service, unless it is a monorepo whose
// workspace packages have their own manifests (then each package is a service).
import YAML from "yaml";
import { slugify, type AnalyzerWarning } from "@catalog/shared";
import { MANIFEST_FILES, manifestsAt, primaryManifest } from "./manifests";
import { byCodePoint, isSkippedPath } from "./paths";

export interface RepoSnapshot {
  metadata: { name: string; description: string; defaultBranch: string };
  /** Repo-relative path -> UTF-8 contents. */
  files: Record<string, string>;
  /** Problems found while fetching the repo (e.g. a skipped 2 MB file); attached like repo-level warnings. */
  warnings?: readonly AnalyzerWarning[];
}

export interface DiscoveredService {
  slug: string;
  name: string;
  repo: string;
  /** Service folder, "" for the repo root. */
  root: string;
  description: string | null;
  manifestPath: string | null;
}

/** Workspace globs from package.json `workspaces` or pnpm-workspace.yaml. */
function workspaceGlobs(repo: RepoSnapshot): { globs: string[]; warnings: AnalyzerWarning[] } {
  const warnings: AnalyzerWarning[] = [];
  const globs = [...(primaryManifest(repo.files, "")?.workspaces ?? [])];
  const pnpmPath = "pnpm-workspace.yaml";
  const pnpm = repo.files[pnpmPath];
  if (pnpm !== undefined) {
    try {
      const doc: unknown = YAML.parse(pnpm, { logLevel: "error" });
      const pkgs = (doc as { packages?: unknown } | null)?.packages;
      if (Array.isArray(pkgs))
        globs.push(...pkgs.filter((p): p is string => typeof p === "string"));
    } catch (err) {
      warnings.push({
        source: { repo: repo.metadata.name, path: pnpmPath },
        message: `invalid YAML: ${(err as Error).message.split("\n")[0]}`,
      });
    }
  }
  return { globs, warnings };
}

/** Workspace glob -> RegExp over folder paths: `*`, `?`, and `**` (zero or more folders). */
export function globToRegExp(glob: string): RegExp {
  const segments = glob.replace(/^\.\//, "").replace(/\/+$/, "").split("/");
  const parts = segments.map((seg) =>
    seg === "**"
      ? null
      : seg
          .replace(/[.+^${}()|[\]\\]/g, "\\$&")
          .replace(/\*/g, "[^/]*")
          .replace(/\?/g, "[^/]"),
  );
  let body = "";
  parts.forEach((part, i) => {
    if (part === null) body += i === 0 ? "(?:[^/]+/)*" : "(?:/[^/]+)*";
    else body += (i === 0 || (parts[i - 1] === null && i === 1) ? "" : "/") + part;
  });
  return new RegExp(`^${body}$`);
}

/** Strip an npm scope ("@acme/checkout-api" -> "checkout-api"); Go module -> last segment, skipping /vN. */
export function displayName(name: string): string {
  const segments = name.replace(/^@[^/]+\//, "").split("/");
  const last = segments.pop() ?? name;
  return /^v\d+$/.test(last) && segments.length > 0 ? (segments.pop() ?? last) : last;
}

export function discoverServices(repo: RepoSnapshot): {
  services: DiscoveredService[];
  warnings: AnalyzerWarning[];
} {
  const repoName = repo.metadata.name;
  const { globs, warnings } = workspaceGlobs(repo);

  if (globs.length > 0) {
    const include = globs.filter((g) => !g.startsWith("!")).map(globToRegExp);
    const exclude = globs.filter((g) => g.startsWith("!")).map((g) => globToRegExp(g.slice(1)));
    const dirs = new Set<string>();
    for (const path of Object.keys(repo.files)) {
      const file = path.split("/").pop() ?? "";
      const dir = path.slice(0, -file.length - 1);
      if (!dir || !(MANIFEST_FILES as readonly string[]).includes(file) || isSkippedPath(dir))
        continue;
      if (include.some((re) => re.test(dir)) && !exclude.some((re) => re.test(dir))) dirs.add(dir);
    }
    const services = [...dirs].sort(byCodePoint).flatMap((root): DiscoveredService[] => {
      const manifest = primaryManifest(repo.files, root);
      if (!manifest) {
        // Manifest present but unparseable: not a service, but say so.
        for (const m of manifestsAt(repo.files, root)) {
          if (!m.result.ok) {
            warnings.push({
              source: { repo: repoName, path: m.path },
              message: `workspace package skipped: ${m.file}: ${m.result.error}`,
            });
          }
        }
        return [];
      }
      const name = displayName(manifest.name ?? root);
      return [
        {
          slug: slugify(name),
          name,
          repo: repoName,
          root,
          description: manifest.description,
          manifestPath: manifest.path,
        },
      ];
    });
    if (services.length > 0) return { services, warnings };
  }

  const manifest = primaryManifest(repo.files, "");
  return {
    services: [
      {
        slug: slugify(repoName),
        name: repoName,
        repo: repoName,
        root: "",
        description: repo.metadata.description || manifest?.description || null,
        manifestPath: manifest?.path ?? null,
      },
    ],
    warnings,
  };
}
