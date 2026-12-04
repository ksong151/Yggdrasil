// The analyzer contract (../CONTRACT.md), checked for every registered analyzer
// against every fixture repo, plus self-tests proving the checks catch violations.
import { describe, expect, it } from "vitest";
import type { Analyzer, RepoFiles } from "@catalog/shared";
import { discoverServices } from "../src/discovery";
import { analyzers } from "../src/registry";
import { contractViolations } from "./contract";
import { allFixtureRepos } from "./fixtures";

const repos = allFixtureRepos();
// Every repo at its root, plus every discovered monorepo package root.
const inputs: RepoFiles[] = repos.flatMap((r) => {
  const roots = new Set(["", ...discoverServices(r).services.map((s) => s.root)]);
  return [...roots].map((root) => ({ repo: r.metadata.name, root, files: r.files }));
});

describe("fixtures", () => {
  it("loads all 13 acme repos and 4 edge-case repos", () => {
    expect(repos.map((r) => r.metadata.name)).toHaveLength(17);
  });
});

describe("registry", () => {
  it("registers every analyzer", () => {
    expect(Object.keys(analyzers).sort()).toEqual(["docs", "owners", "stack", "workflows"]);
  });
});

for (const [name, analyzer] of Object.entries(analyzers)) {
  describe(`contract: ${name}`, () => {
    for (const input of inputs) {
      it(`${input.repo} (root "${input.root}")`, () => {
        expect(contractViolations(analyzer, input)).toEqual([]);
      });
    }
  });
}

describe("contract checks catch violations", () => {
  const input: RepoFiles = { repo: "r", root: "", files: { "README.md": "# R\n" } };
  const fact = (path: string, extra = "") => ({
    kind: "doc" as const,
    title: `R${extra}`,
    path,
    excerpt: "",
    source: { repo: "r", path },
  });
  const differs = "output differs between runs (clock, randomness, or unstable order)";
  const bad: Record<string, [Analyzer, string]> = {
    random: [
      () => ({ facts: [fact("README.md", String(Math.random()))], warnings: [] }),
      "used Math.random",
    ],
    "swallowed random": [
      () => {
        try {
          Math.random();
        } catch {
          // an analyzer catching the trap still violates the contract
        }
        return { facts: [], warnings: [] };
      },
      "used Math.random",
    ],
    "Date.now": [
      () => ({ facts: [fact("README.md", String(Date.now()))], warnings: [] }),
      "used Date.now",
    ],
    clock: [
      () => ({ facts: [fact("README.md", new Date().toISOString())], warnings: [] }),
      differs,
    ],
    throws: [
      () => {
        throw new Error("boom");
      },
      "threw: boom",
    ],
    "missing source path": [
      () => ({ facts: [fact("nope.md")], warnings: [] }),
      "doc fact citing r:nope.md: path not in files",
    ],
    "unstable order": [
      (i) => ({ facts: Object.keys(i.files).map((p) => fact(p)), warnings: [] }),
      differs,
    ],
  };
  const twoFiles: RepoFiles = { ...input, files: { "a.md": "", "b.md": "" } };

  for (const [label, [analyzer, violation]] of Object.entries(bad)) {
    it(`flags: ${label}`, () => {
      const subject = label === "unstable order" ? twoFiles : input;
      expect(contractViolations(analyzer, subject)).toContain(violation);
    });
  }

  it("flags facts outside the service root", () => {
    const scoped: RepoFiles = {
      repo: "r",
      root: "pkg",
      files: { "README.md": "", "pkg/a.md": "" },
    };
    expect(
      contractViolations(() => ({ facts: [fact("README.md")], warnings: [] }), scoped),
    ).toEqual(['doc fact citing r:README.md: outside root "pkg"']);
  });
});
