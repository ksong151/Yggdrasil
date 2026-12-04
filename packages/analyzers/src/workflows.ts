// Workflows analyzer (spec 05): GitHub Actions workflow files -> one `workflow`
// fact per workflow that runs for this service. Live run status is not an
// analyzer's job (no network); the sync worker fetches it separately.
import YAML from "yaml";
import type { AnalyzerResult, AnalyzerWarning, Fact, RepoFiles } from "@catalog/shared";
import { byCodePoint } from "./paths";

/** GitHub only reads workflow files directly in this folder, at the repo root. */
export function isWorkflowPath(path: string): boolean {
  return /^\.github\/workflows\/[^/]+\.ya?ml$/.test(path);
}

const isMap = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

/** Event names under `on:`, which may be a string, a list or a map. */
function triggersOf(on: unknown): string[] {
  if (typeof on === "string") return [on];
  if (Array.isArray(on)) return strings(on);
  return isMap(on) ? Object.keys(on) : [];
}

/** `paths` of the push trigger, or of pull_request when there's no push trigger. */
function pathFilters(on: unknown): string[] {
  if (!isMap(on)) return [];
  const event = "push" in on ? on.push : on.pull_request;
  return isMap(event) ? strings(event.paths) : [];
}

/**
 * Whether a workflow with these `paths` filters can run for changes under
 * `root`. Conservative: a filter counts when its literal prefix (before the
 * first glob character) leads into or out of the service folder.
 */
export function coversRoot(filters: readonly string[], root: string): boolean {
  const positive = filters.filter((f) => f && !f.startsWith("!"));
  if (root === "" || positive.length === 0) return true;
  const dir = `${root}/`;
  return positive.some((filter) => {
    const glob = filter.search(/[*?[+]/);
    // No glob: an exact path, which is in the service only if it is the folder or under it.
    if (glob === -1) return filter === root || filter.startsWith(dir);
    const literal = filter.slice(0, glob);
    return dir.startsWith(literal) || literal.startsWith(dir);
  });
}

export function workflowsAnalyzer(input: RepoFiles): AnalyzerResult {
  const { repo, root, files } = input;
  const facts: Fact[] = [];
  const warnings: AnalyzerWarning[] = [];
  const paths = Object.keys(files).filter(isWorkflowPath).sort(byCodePoint);
  for (const path of paths) {
    const warn = (message: string) => warnings.push({ source: { repo, path }, message });
    let doc: unknown;
    try {
      // logLevel "error": yaml would otherwise print warnings (a side effect).
      doc = YAML.parse(files[path] ?? "", { logLevel: "error" });
    } catch (err) {
      warn(`invalid YAML: ${(err as Error).message.split("\n")[0]}`);
      continue;
    }
    if (!isMap(doc)) {
      warn("not a workflow: expected a mapping with `on` and `jobs`");
      continue;
    }
    if (!("on" in doc) || !isMap(doc.jobs)) {
      warn(`not a workflow: missing \`${"on" in doc ? "jobs" : "on"}\``);
      continue;
    }
    if (!coversRoot(pathFilters(doc.on), root)) continue;
    const name = typeof doc.name === "string" && doc.name.trim() ? doc.name.trim() : path;
    facts.push({
      kind: "workflow",
      name,
      path,
      triggers: triggersOf(doc.on),
      jobs: Object.keys(doc.jobs),
      source: { repo, path },
    });
  }
  return { facts, warnings };
}
