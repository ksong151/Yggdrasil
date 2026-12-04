// Checks one analyzer run against the contract in ../CONTRACT.md.
import { vi } from "vitest";
import type { Analyzer, AnalyzerResult, RepoFiles } from "@catalog/shared";
import { CODEOWNERS_PATHS } from "../src/owners";
import { isUnder } from "../src/paths";
import { isWorkflowPath } from "../src/workflows";

/** Repo-level files any service's facts may cite, outside its root. */
export const isRepoLevelFile = (path: string): boolean =>
  CODEOWNERS_PATHS.includes(path) || isWorkflowPath(path);

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}

function runTrapped(
  analyzer: Analyzer,
  input: RepoFiles,
  now: string,
): { result?: AnalyzerResult; violations: string[] } {
  const violations: string[] = [];
  vi.useFakeTimers();
  vi.setSystemTime(new Date(now));
  const trap = (what: string) => () => {
    violations.push(`used ${what}`);
    throw new Error(`analyzer used ${what}`);
  };
  const spies = [
    vi.spyOn(Math, "random").mockImplementation(trap("Math.random")),
    vi.spyOn(Date, "now").mockImplementation(trap("Date.now")),
    vi.spyOn(globalThis, "fetch").mockImplementation(trap("fetch")),
  ];
  try {
    return { result: analyzer(deepFreeze(input)), violations };
  } catch (err) {
    violations.push(`threw: ${(err as Error).message}`);
    return { violations };
  } finally {
    for (const spy of spies) spy.mockRestore();
    vi.useRealTimers();
  }
}

/** Every contract violation for this analyzer on this input (empty = compliant). */
export function contractViolations(analyzer: Analyzer, input: RepoFiles): string[] {
  const reversed = Object.fromEntries(Object.entries(input.files).reverse());
  const first = runTrapped(
    analyzer,
    { ...input, files: { ...input.files } },
    "2020-01-01T00:00:00Z",
  );
  const second = runTrapped(analyzer, { ...input, files: reversed }, "2031-06-15T12:34:56Z");
  const violations = [...new Set([...first.violations, ...second.violations])];
  if (!first.result || !second.result) return violations;

  if (JSON.stringify(first.result) !== JSON.stringify(second.result)) {
    violations.push("output differs between runs (clock, randomness, or unstable order)");
  }
  const paths = new Set(Object.keys(input.files));
  for (const fact of first.result.facts) {
    const where = `${fact.kind} fact citing ${fact.source.repo}:${fact.source.path}`;
    if (fact.source.repo !== input.repo) violations.push(`${where}: wrong repo`);
    if (!paths.has(fact.source.path)) violations.push(`${where}: path not in files`);
    else if (!isUnder(input.root, fact.source.path) && !isRepoLevelFile(fact.source.path))
      violations.push(`${where}: outside root "${input.root}"`);
  }
  for (const w of first.result.warnings) {
    if (w.source.repo !== input.repo) violations.push(`warning "${w.message}": wrong repo`);
    if (!paths.has(w.source.path)) violations.push(`warning "${w.message}": path not in files`);
    if (!w.message) violations.push("warning with empty message");
  }
  return violations;
}
