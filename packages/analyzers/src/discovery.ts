// Service discovery: a repo is one service, unless it is a monorepo whose
// workspace packages have their own manifests (then each package is a service).
import YAML from "yaml";
import { slugify, type AnalyzerWarning } from "@catalog/shared";
import { MANIFEST_FILES, primaryManifest } from "./manifests";
import { isSkippedPath } from "./paths";

export interface RepoSnapshot {
  metadata: { name: string; description: string; defaultBranch: string };
  /** Repo-relative path -> UTF-8 contents. */
  files: Record<string, string>;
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
      const doc: unknown = YAML.parse(pnpm);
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
  return { globs: globs.filter((g) => !g.startsWith("!")), warnings };
}

function globToRegExp(glob: string): RegExp {
  const body = glob
    .replace(/^\.\//, "")
    .replace(/\/+$/, "")
    .split("/")
    .map((seg) =>
      seg === "**" ? ".+" : seg.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]+"),
    )
    .join("/");
  return new RegExp(`^${body}$`);
}

/** Strip an npm scope: "@acme/checkout-api" -> "checkout-api"; Go module -> last segment. */
function displayName(name: string): string {
  return (
    name
      .replace(/^@[^/]+\//, "")
      .split("/")
      .pop() ?? name
  );
}

export function discoverServices(repo: RepoSnapshot): {
  services: DiscoveredService[];
  warnings: AnalyzerWarning[];
} {
  const repoName = repo.metadata.name;
  const { globs, warnings } = workspaceGlobs(repo);

  if (globs.length > 0) {
    const patterns = globs.map(globToRegExp);
    const dirs = new Set<string>();
    for (const path of Object.keys(repo.files)) {
      const file = path.split("/").pop() ?? "";
      const dir = path.slice(0, -file.length - 1);
      if (dir && (MANIFEST_FILES as readonly string[]).includes(file) && !isSkippedPath(dir)) {
        if (patterns.some((re) => re.test(dir))) dirs.add(dir);
      }
    }
    const services = [...dirs].sort().flatMap((root): DiscoveredService[] => {
      const manifest = primaryManifest(repo.files, root);
      if (!manifest) return []; // manifest present but unparseable: not a service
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
