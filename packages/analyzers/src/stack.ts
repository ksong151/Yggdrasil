// Stack analyzer: language, framework, published package name, and dependencies.
import type { AnalyzerResult, AnalyzerWarning, Ecosystem, Fact, RepoFiles } from "@catalog/shared";
import { manifestsAt, type Manifest } from "./manifests";
import { byCodePoint, filesUnder, joinRoot } from "./paths";

/** File extension -> language, for counting source files. */
export const EXTENSIONS = new Map([
  ["ts", "TypeScript"],
  ["tsx", "TypeScript"],
  ["js", "JavaScript"],
  ["jsx", "JavaScript"],
  ["mjs", "JavaScript"],
  ["cjs", "JavaScript"],
  ["py", "Python"],
  ["go", "Go"],
]);

/** Dependency name (or prefix, ending in "/") -> framework. First match wins. */
const FRAMEWORKS: Record<Ecosystem, [string, string][]> = {
  npm: [
    ["next", "Next.js"],
    ["@nestjs/core", "NestJS"],
    ["fastify", "Fastify"],
    ["express", "Express"],
    ["hono", "Hono"],
    ["react", "React"],
    ["vue", "Vue"],
  ],
  pypi: [
    ["fastapi", "FastAPI"],
    ["django", "Django"],
    ["flask", "Flask"],
    ["apache-airflow", "Airflow"],
  ],
  go: [
    ["github.com/gin-gonic/gin", "Gin"],
    ["github.com/go-chi/chi/", "chi"],
    ["github.com/labstack/echo/", "Echo"],
  ],
};

function matches(dep: string, key: string): boolean {
  return key.endsWith("/") ? dep.startsWith(key) || dep === key.slice(0, -1) : dep === key;
}

/** Language -> sorted files with that extension, under root. */
function tally(input: RepoFiles): Map<string, string[]> {
  const byLang = new Map<string, string[]>();
  for (const path of filesUnder(input.files, input.root)) {
    const lang = EXTENSIONS.get(path.split(".").pop() ?? "");
    if (lang) byLang.set(lang, [...(byLang.get(lang) ?? []), path]);
  }
  return byLang;
}

function language(
  input: RepoFiles,
  manifest: Manifest | null,
): { value: string; path: string } | null {
  const counts = tally(input);
  const count = (lang: string) => counts.get(lang)?.length ?? 0;
  if (manifest?.ecosystem === "pypi") return { value: "Python", path: manifest.path };
  if (manifest?.ecosystem === "go") return { value: "Go", path: manifest.path };
  if (manifest?.ecosystem === "npm") {
    const ts =
      manifest.dependencies.some((d) => d.name === "typescript") ||
      input.files[joinRoot(input.root, "tsconfig.json")] !== undefined ||
      count("TypeScript") > count("JavaScript");
    return { value: ts ? "TypeScript" : "JavaScript", path: manifest.path };
  }
  // No manifest: the most common source language wins (ties: alphabetical).
  const best = [...counts.entries()].sort(
    (a, b) => b[1].length - a[1].length || byCodePoint(a[0], b[0]),
  )[0];
  return best?.[1][0] ? { value: best[0], path: best[1][0] } : null;
}

export function stackAnalyzer(input: RepoFiles): AnalyzerResult {
  const { repo, root, files } = input;
  const facts: Fact[] = [];
  const warnings: AnalyzerWarning[] = [];
  const parsed: Manifest[] = [];

  for (const m of manifestsAt(files, root)) {
    if (m.result.ok) parsed.push(m.result.manifest);
    else warnings.push({ source: { repo, path: m.path }, message: `${m.file}: ${m.result.error}` });
  }
  const primary = parsed[0] ?? null;

  const lang = language(input, primary);
  if (lang) facts.push({ kind: "language", value: lang.value, source: { repo, path: lang.path } });

  if (primary) {
    // Runtime dependencies decide; dev-only ones (a library's test setup) are a fallback.
    const pick = (scope: string) => {
      const names = primary.dependencies.filter((d) => d.scope === scope).map((d) => d.name);
      return FRAMEWORKS[primary.ecosystem].find(([key]) => names.some((n) => matches(n, key)));
    };
    const framework = pick("runtime") ?? pick("dev");
    if (framework) {
      facts.push({ kind: "framework", value: framework[1], source: { repo, path: primary.path } });
    }
  }

  for (const m of parsed) {
    const source = { repo, path: m.path };
    if (m.name) facts.push({ kind: "package", name: m.name, ecosystem: m.ecosystem, source });
    const deps = [...m.dependencies].sort(
      (a, b) => byCodePoint(a.scope, b.scope) || byCodePoint(a.name, b.name),
    );
    for (const d of deps) {
      facts.push({ kind: "dependency", ...d, ecosystem: m.ecosystem, source });
    }
  }
  return { facts, warnings };
}
