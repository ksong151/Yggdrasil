// The analyzer contract (see ../CONTRACT.md), checked for every registered
// analyzer against every fixture repo.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Analyzer, AnalyzerResult, RepoFiles } from "@catalog/shared";
import { analyzers } from "../src/registry";
import { allFixtureRepos } from "./fixtures";

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}

/** Run an analyzer with the network, randomness and the clock booby-trapped. */
function runIsolated(analyzer: Analyzer, input: RepoFiles, now: string): AnalyzerResult {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(now));
  vi.spyOn(Math, "random").mockImplementation(() => {
    throw new Error("analyzer used Math.random");
  });
  vi.spyOn(globalThis, "fetch").mockImplementation(() => {
    throw new Error("analyzer used fetch");
  });
  return analyzer(input);
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const repos = allFixtureRepos();

describe("fixtures", () => {
  it("loads every fixture repo with metadata", () => {
    expect(repos.length).toBeGreaterThanOrEqual(13);
    for (const repo of repos) expect(repo.metadata.name).toBeTruthy();
  });
});

for (const [name, analyzer] of Object.entries(analyzers)) {
  describe(`analyzer contract: ${name}`, () => {
    for (const repo of repos) {
      const input = (): RepoFiles =>
        deepFreeze({ repo: repo.metadata.name, root: "", files: { ...repo.files } });

      it(`${repo.metadata.name}: never throws, is deterministic, cites sources`, () => {
        const first = runIsolated(analyzer, input(), "2020-01-01T00:00:00Z");
        const second = runIsolated(analyzer, input(), "2031-06-15T12:34:56Z");
        expect(second).toEqual(first);

        for (const fact of first.facts) {
          expect(fact.source.repo).toBe(repo.metadata.name);
          expect(Object.keys(repo.files)).toContain(fact.source.path);
        }
        for (const warning of first.warnings) {
          expect(warning.source.repo).toBe(repo.metadata.name);
          expect(warning.message).toBeTruthy();
        }
      });
    }
  });
}
