// Parsers for the three manifest formats. Pure; return errors instead of throwing.
import TOML from "@iarna/toml";
import type { DependencyScope, Ecosystem } from "@catalog/shared";
import { joinRoot } from "./paths";

export const MANIFEST_FILES = ["package.json", "pyproject.toml", "go.mod"] as const;
export type ManifestFile = (typeof MANIFEST_FILES)[number];

export interface ManifestDependency {
  name: string;
  version: string | null;
  scope: DependencyScope;
}

export interface Manifest {
  file: ManifestFile;
  path: string;
  ecosystem: Ecosystem;
  name: string | null;
  description: string | null;
  /** Raw author/maintainer strings, e.g. "Dana Whitfield <dana@example.com>". */
  people: string[];
  dependencies: ManifestDependency[];
  /** Workspace globs (package.json `workspaces`), if this is a monorepo root. */
  workspaces: string[];
}

export type ParseResult = { ok: true; manifest: Manifest } | { ok: false; error: string };

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** "Name <email> (url)" or { name, email } -> "Name <email>". */
function person(v: unknown): string | null {
  if (typeof v === "string") return str(v.replace(/\s*\(.*\)\s*$/, ""));
  if (isObj(v)) {
    const name = str(v.name);
    const email = str(v.email);
    if (name && email) return `${name} <${email}>`;
    return name ?? email;
  }
  return null;
}

function people(...lists: unknown[]): string[] {
  const out: string[] = [];
  for (const list of lists) {
    const items = Array.isArray(list) ? list : list === undefined ? [] : [list];
    for (const item of items) {
      const p = person(item);
      if (p) out.push(p);
    }
  }
  return out;
}

function depTable(table: unknown, scope: DependencyScope): ManifestDependency[] {
  if (!isObj(table)) return [];
  return Object.entries(table).map(([name, version]) => ({
    name,
    version: typeof version === "string" ? version : isObj(version) ? str(version.version) : null,
    scope,
  }));
}

function parsePackageJson(path: string, content: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch (err) {
    return { ok: false, error: `invalid JSON: ${(err as Error).message}` };
  }
  if (!isObj(data)) return { ok: false, error: "package.json is not an object" };
  const ws = data.workspaces;
  const workspaces = Array.isArray(ws)
    ? ws.filter((w): w is string => typeof w === "string")
    : isObj(ws) && Array.isArray(ws.packages)
      ? ws.packages.filter((w): w is string => typeof w === "string")
      : [];
  return {
    ok: true,
    manifest: {
      file: "package.json",
      path,
      ecosystem: "npm",
      name: str(data.name),
      description: str(data.description),
      people: people(data.author, data.maintainers),
      dependencies: [
        ...depTable(data.dependencies, "runtime"),
        ...depTable(data.devDependencies, "dev"),
      ],
      workspaces,
    },
  };
}

/** PEP 508 requirement -> name and the rest, e.g. "uvicorn[standard]>=0.31". */
function pep508(req: string): ManifestDependency | null {
  const m = /^\s*([A-Za-z0-9][A-Za-z0-9._-]*)\s*(?:\[[^\]]*\])?\s*([^;]*)/.exec(req);
  if (!m?.[1]) return null;
  return { name: m[1], version: str(m[2]), scope: "runtime" };
}

const DEV_GROUPS = new Set(["dev", "test", "tests", "lint", "docs", "typing"]);

function parsePyproject(path: string, content: string): ParseResult {
  let data: Json;
  try {
    data = TOML.parse(content) as Json;
  } catch (err) {
    return { ok: false, error: `invalid TOML: ${(err as Error).message.split("\n")[0]}` };
  }
  const project = isObj(data.project) ? data.project : {};
  const tool = isObj(data.tool) ? data.tool : {};
  const poetry = isObj(tool.poetry) ? tool.poetry : {};
  const deps: ManifestDependency[] = [];
  if (Array.isArray(project.dependencies)) {
    for (const r of project.dependencies) {
      const d = typeof r === "string" ? pep508(r) : null;
      if (d) deps.push(d);
    }
  }
  if (isObj(project["optional-dependencies"])) {
    for (const [group, reqs] of Object.entries(project["optional-dependencies"])) {
      if (!Array.isArray(reqs)) continue;
      // Only tooling groups are dev-only; other extras (e.g. "postgres") ship at runtime.
      const scope: DependencyScope = DEV_GROUPS.has(group) ? "dev" : "runtime";
      for (const r of reqs) {
        const d = typeof r === "string" ? pep508(r) : null;
        if (d) deps.push({ ...d, scope });
      }
    }
  }
  deps.push(...depTable(poetry.dependencies, "runtime").filter((d) => d.name !== "python"));
  deps.push(...depTable(poetry["dev-dependencies"], "dev"));
  if (isObj(poetry.group)) {
    for (const group of Object.values(poetry.group)) {
      if (isObj(group)) deps.push(...depTable(group.dependencies, "dev"));
    }
  }
  const name = str(project.name) ?? str(poetry.name);
  if (!name && deps.length === 0) {
    return { ok: false, error: "no [project] or [tool.poetry] table" };
  }
  return {
    ok: true,
    manifest: {
      file: "pyproject.toml",
      path,
      ecosystem: "pypi",
      name,
      description: str(project.description) ?? str(poetry.description),
      people: people(project.authors, project.maintainers, poetry.authors, poetry.maintainers),
      dependencies: deps,
      workspaces: [],
    },
  };
}

function parseGoMod(path: string, content: string): ParseResult {
  // Indirect requires are transitive dependencies; the service doesn't use them directly.
  const lines = content
    .split("\n")
    .filter((l) => !/\/\/\s*indirect\b/.test(l))
    .map((l) => l.replace(/\/\/.*$/, "").trim());
  const moduleLine = lines.find((l) => l.startsWith("module "));
  const name = moduleLine ? str(moduleLine.slice("module ".length)) : null;
  if (!name) return { ok: false, error: "missing `module` directive" };
  const deps: ManifestDependency[] = [];
  let inBlock = false;
  for (const line of lines) {
    if (line === "require (") inBlock = true;
    else if (inBlock && line === ")") inBlock = false;
    else {
      const spec = inBlock ? line : line.startsWith("require ") ? line.slice(8).trim() : null;
      const [dep, version] = spec ? spec.split(/\s+/) : [];
      if (dep) deps.push({ name: dep, version: version ?? null, scope: "runtime" });
    }
  }
  if (inBlock) return { ok: false, error: "unterminated `require (` block" };
  return {
    ok: true,
    manifest: {
      file: "go.mod",
      path,
      ecosystem: "go",
      name,
      description: null,
      people: [],
      dependencies: deps,
      workspaces: [],
    },
  };
}

export function parseManifest(file: ManifestFile, path: string, content: string): ParseResult {
  switch (file) {
    case "package.json":
      return parsePackageJson(path, content);
    case "pyproject.toml":
      return parsePyproject(path, content);
    case "go.mod":
      return parseGoMod(path, content);
  }
}

/** Every manifest directly in `root`, in priority order (parsed or not). */
export function manifestsAt(
  files: Readonly<Record<string, string>>,
  root: string,
): { file: ManifestFile; path: string; result: ParseResult }[] {
  return MANIFEST_FILES.flatMap((file) => {
    const path = joinRoot(root, file);
    const content = files[path];
    return content === undefined
      ? []
      : [{ file, path, result: parseManifest(file, path, content) }];
  });
}

/** The first manifest in `root` that parses, if any. */
export function primaryManifest(
  files: Readonly<Record<string, string>>,
  root: string,
): Manifest | null {
  for (const m of manifestsAt(files, root)) if (m.result.ok) return m.result.manifest;
  return null;
}
