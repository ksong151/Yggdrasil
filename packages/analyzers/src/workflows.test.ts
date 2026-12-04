// Tests for the workflows analyzer (spec 05, "Analyzer" acceptance criteria).
import { describe, expect, it } from "vitest";
import type { AnalyzerResult, Fact, RepoFiles } from "@catalog/shared";
import { coversRoot, isWorkflowPath, workflowsAnalyzer } from "./workflows";
import { discoverServices } from "./discovery";
import { analyzers } from "./registry";
import { contractViolations } from "../test/contract";
import { allFixtureRepos, repoByName } from "../test/fixtures";

const run = (repo: string, root = "") =>
  workflowsAnalyzer({ repo, root, files: repoByName(repo).files });

/** Workflow paths a result's facts point at, in output order. */
const paths = (result: AnalyzerResult) =>
  result.facts.map((f) => (f.kind === "workflow" ? f.path : `not a workflow: ${f.kind}`));

/** Warnings as [repo, path] pairs, sorted (the spec doesn't fix warning order). */
const warnedFiles = (result: AnalyzerResult) =>
  result.warnings.map((w) => [w.source.repo, w.source.path]).sort();

/** One workflow file at the repo root, analyzed for `root`. */
const single = (yaml: string, root = "", file = ".github/workflows/ci.yml") =>
  workflowsAnalyzer({ repo: "r", root, files: { [file]: yaml } });

// A three-package monorepo like storefront, for inline path-filter cases.
const ROOTS = ["packages/cart-widget", "packages/checkout-api", "packages/web"];
const monorepoFiles = (workflow: string): Record<string, string> => ({
  "package.json": '{ "name": "mono", "private": true }\n',
  "pnpm-workspace.yaml": 'packages:\n  - "packages/*"\n',
  ...Object.fromEntries(ROOTS.map((r) => [`${r}/package.json`, `{ "name": "${r}" }\n`])),
  ".github/workflows/ci.yml": workflow,
});
/** Which package roots `workflow` covers. */
const coveredRoots = (workflow: string) =>
  ROOTS.filter(
    (root) =>
      workflowsAnalyzer({ repo: "mono", root, files: monorepoFiles(workflow) }).facts.length > 0,
  );

/** A push-triggered workflow with these `paths` filters. */
const pushPaths = (...filters: string[]) =>
  [
    "on:",
    "  push:",
    "    paths:",
    ...filters.map((f) => `      - "${f}"`),
    "jobs:",
    "  build:",
    "    runs-on: ubuntu-latest",
    "",
  ].join("\n");

// Expected storefront facts (fixtures/orgs/acme/storefront/.github/workflows/).
const storefront = {
  ci: {
    kind: "workflow",
    name: "Web CI",
    path: ".github/workflows/ci.yml",
    triggers: ["push", "pull_request"],
    jobs: ["build", "test"],
    source: { repo: "storefront", path: ".github/workflows/ci.yml" },
  },
  checkoutApi: {
    kind: "workflow",
    name: "Checkout API",
    path: ".github/workflows/checkout-api.yml",
    triggers: ["push"],
    jobs: ["test"],
    source: { repo: "storefront", path: ".github/workflows/checkout-api.yml" },
  },
  release: {
    kind: "workflow",
    // No `name:` in release.yml, so GitHub (and we) show the path.
    name: ".github/workflows/release.yml",
    path: ".github/workflows/release.yml",
    triggers: ["workflow_dispatch"],
    jobs: ["publish"],
    source: { repo: "storefront", path: ".github/workflows/release.yml" },
  },
} satisfies Record<string, Fact>;

describe("workflowsAnalyzer: single-repo services", () => {
  // AC: Given inventory-service/.github/workflows/ci.yaml, the service gets one workflow
  // fact with its name, triggers ["push", "pull_request"], its job ids, and
  // source { repo: "inventory-service", path: ".github/workflows/ci.yaml" }.
  it("emits one fact for inventory-service's ci.yaml", () => {
    const result = run("inventory-service");
    expect(result).toEqual({
      facts: [
        {
          kind: "workflow",
          name: "CI",
          path: ".github/workflows/ci.yaml",
          triggers: ["push", "pull_request"],
          jobs: ["test", "lint"],
          source: { repo: "inventory-service", path: ".github/workflows/ci.yaml" },
        },
      ],
      warnings: [],
    });
    // The source is a file, not a line: no `line` key at all.
    expect(Object.keys(result.facts[0]!.source).sort()).toEqual(["path", "repo"]);
  });

  // AC: Given `on: push` (string) and `on: [push, workflow_dispatch]` (list), triggers
  // are ["push"] and ["push", "workflow_dispatch"].
  it("reads the string and list forms of `on:`", () => {
    const jobs = "jobs:\n  build:\n    runs-on: ubuntu-latest\n";
    expect(single(`name: S\non: push\n${jobs}`).facts).toEqual([
      {
        kind: "workflow",
        name: "S",
        path: ".github/workflows/ci.yml",
        triggers: ["push"],
        jobs: ["build"],
        source: { repo: "r", path: ".github/workflows/ci.yml" },
      },
    ]);
    expect(single(`name: L\non: [push, workflow_dispatch]\n${jobs}`).facts).toEqual([
      {
        kind: "workflow",
        name: "L",
        path: ".github/workflows/ci.yml",
        triggers: ["push", "workflow_dispatch"],
        jobs: ["build"],
        source: { repo: "r", path: ".github/workflows/ci.yml" },
      },
    ]);
  });

  // Requirement 2: map-form triggers and job ids keep file order (not sorted).
  it("keeps triggers and jobs in file order", () => {
    const yaml = [
      "name: Order",
      "on:",
      "  workflow_dispatch:",
      "  schedule:",
      "    - cron: '0 3 * * *'",
      "  push:",
      "jobs:",
      "  zeta:",
      "    runs-on: ubuntu-latest",
      "  alpha:",
      "    runs-on: ubuntu-latest",
      "  mid:",
      "    runs-on: ubuntu-latest",
      "",
    ].join("\n");
    const [fact] = single(yaml).facts;
    expect(fact).toMatchObject({
      triggers: ["workflow_dispatch", "schedule", "push"],
      jobs: ["zeta", "alpha", "mid"],
    });
  });

  // AC: Given a workflow without `name:`, the fact's name is its path.
  it("names a workflow without `name:` by its path", () => {
    const result = single(
      "on: [push]\njobs:\n  only:\n    runs-on: ubuntu-latest\n",
      "",
      ".github/workflows/unnamed.yaml",
    );
    expect(result).toEqual({
      facts: [
        {
          kind: "workflow",
          name: ".github/workflows/unnamed.yaml",
          path: ".github/workflows/unnamed.yaml",
          triggers: ["push"],
          jobs: ["only"],
          source: { repo: "r", path: ".github/workflows/unnamed.yaml" },
        },
      ],
      warnings: [],
    });
  });

  // AC: A repo without .github/workflows gives no workflow facts and no warnings.
  it("gives nothing for repos without workflows", () => {
    const without = allFixtureRepos().filter(
      (r) => !Object.keys(r.files).some((p) => p.startsWith(".github/workflows/")),
    );
    // Guard: the loop below must actually cover these fixtures.
    expect(without.map((r) => r.metadata.name)).toEqual(
      expect.arrayContaining(["admin-console", "empty-repo", "legacy-reports", "nested-monorepo"]),
    );
    for (const r of without) {
      for (const root of ["", ...discoverServices(r).services.map((s) => s.root)]) {
        expect(
          workflowsAnalyzer({ repo: r.metadata.name, root, files: r.files }),
          `${r.metadata.name} "${root}"`,
        ).toEqual({ facts: [], warnings: [] });
      }
    }
    expect(workflowsAnalyzer({ repo: "r", root: "", files: {} })).toEqual({
      facts: [],
      warnings: [],
    });
  });

  // Edge: the folder exists but holds nothing GitHub would run.
  it("gives nothing when .github/workflows holds only non-workflow files", () => {
    const result = workflowsAnalyzer({
      repo: "r",
      root: "",
      files: {
        ".github/workflows/README.md": "# Workflows\n",
        ".github/workflows/ci.yml.bak": "on: push\njobs:\n  a:\n    runs-on: x\n",
        ".github/workflow/ci.yml": "on: push\njobs:\n  a:\n    runs-on: x\n",
      },
    });
    expect(result).toEqual({ facts: [], warnings: [] });
  });

  // Edge: duplicate names across files are separate workflows, sorted by path.
  it("keeps same-named workflows in different files as separate facts", () => {
    const wf = "name: CI\non: push\njobs:\n  build:\n    runs-on: ubuntu-latest\n";
    const result = workflowsAnalyzer({
      repo: "r",
      root: "",
      files: { ".github/workflows/ci.yml": wf, ".github/workflows/ci.yaml": wf },
    });
    expect(result.warnings).toEqual([]);
    expect(result.facts).toEqual([
      {
        kind: "workflow",
        name: "CI",
        path: ".github/workflows/ci.yaml",
        triggers: ["push"],
        jobs: ["build"],
        source: { repo: "r", path: ".github/workflows/ci.yaml" },
      },
      {
        kind: "workflow",
        name: "CI",
        path: ".github/workflows/ci.yml",
        triggers: ["push"],
        jobs: ["build"],
        source: { repo: "r", path: ".github/workflows/ci.yml" },
      },
    ]);
  });
});

describe("workflowsAnalyzer: monorepo mapping", () => {
  // AC: ci.yml (paths packages/web/**, packages/cart-widget/**) covers web and
  // cart-widget but not checkout-api; checkout-api.yml covers only checkout-api;
  // release.yml (no filters) covers all three.
  it("maps the storefront workflows to the packages their push paths match", () => {
    expect(run("storefront", "packages/web")).toEqual({
      facts: [storefront.ci, storefront.release],
      warnings: [],
    });
    expect(run("storefront", "packages/cart-widget")).toEqual({
      facts: [storefront.ci, storefront.release],
      warnings: [],
    });
    expect(run("storefront", "packages/checkout-api")).toEqual({
      facts: [storefront.checkoutApi, storefront.release],
      warnings: [],
    });
  });

  it("maps every discovered storefront service, by slug", () => {
    const repo = repoByName("storefront");
    const bySlug = Object.fromEntries(
      discoverServices(repo).services.map((s) => [
        s.slug,
        paths(workflowsAnalyzer({ repo: "storefront", root: s.root, files: repo.files })),
      ]),
    );
    expect(bySlug).toEqual({
      "cart-widget": [".github/workflows/ci.yml", ".github/workflows/release.yml"],
      "checkout-api": [".github/workflows/checkout-api.yml", ".github/workflows/release.yml"],
      "storefront-web": [".github/workflows/ci.yml", ".github/workflows/release.yml"],
    });
  });

  // Open question 3 / requirement 4: a repo-root service is covered by every workflow.
  it("covers the repo root with every workflow, filters or not", () => {
    expect(run("storefront", "")).toEqual({
      facts: [storefront.checkoutApi, storefront.ci, storefront.release],
      warnings: [],
    });
    expect(single(pushPaths("docs/**")).facts.map((f) => f.source.path)).toEqual([
      ".github/workflows/ci.yml",
    ]);
  });

  // AC: Given filters packages/*/src/** or **/*.ts, every package is covered; given only
  // !packages/web/**, every package is covered; given docs/**, none is.
  it("treats wildcard filters as matching every package", () => {
    expect(coveredRoots(pushPaths("packages/*/src/**"))).toEqual(ROOTS);
    expect(coveredRoots(pushPaths("**/*.ts"))).toEqual(ROOTS);
  });

  it("ignores negations, so only-negated filters cover every package", () => {
    expect(coveredRoots(pushPaths("!packages/web/**"))).toEqual(ROOTS);
  });

  it("covers no package for a filter outside every package", () => {
    expect(coveredRoots(pushPaths("docs/**"))).toEqual([]);
  });

  it("combines positive filters with negations by ignoring the negations", () => {
    expect(coveredRoots(pushPaths("packages/web/**", "!packages/web/docs/**"))).toEqual([
      "packages/web",
    ]);
  });

  // Edge (open question 2): with no push trigger, pull_request paths decide.
  it("uses pull_request paths when there is no push trigger", () => {
    const prOnly = [
      "on:",
      "  pull_request:",
      "    paths: ['packages/checkout-api/**']",
      "jobs:",
      "  test:",
      "    runs-on: ubuntu-latest",
      "",
    ].join("\n");
    expect(coveredRoots(prOnly)).toEqual(["packages/checkout-api"]);
  });

  it("ignores pull_request paths when push exists", () => {
    const both = [
      "on:",
      "  push:",
      "    paths: ['packages/web/**']",
      "  pull_request:",
      "    paths: ['packages/checkout-api/**']",
      "jobs:",
      "  test:",
      "    runs-on: ubuntu-latest",
      "",
    ].join("\n");
    expect(coveredRoots(both)).toEqual(["packages/web"]);

    // An unfiltered push wins over a filtered pull_request: every package.
    const pushUnfiltered = [
      "on:",
      "  push:",
      "    branches: [main]",
      "  pull_request:",
      "    paths: ['docs/**']",
      "jobs:",
      "  test:",
      "    runs-on: ubuntu-latest",
      "",
    ].join("\n");
    expect(coveredRoots(pushUnfiltered)).toEqual(ROOTS);
  });

  it("covers every package for string and list triggers (no filters possible)", () => {
    const jobs = "jobs:\n  t:\n    runs-on: ubuntu-latest\n";
    expect(coveredRoots(`on: push\n${jobs}`)).toEqual(ROOTS);
    expect(coveredRoots(`on: [pull_request]\n${jobs}`)).toEqual(ROOTS);
  });

  // Edge: a monorepo package's own .github/workflows is not read (GitHub ignores it).
  it("ignores workflow folders inside packages", () => {
    const result = workflowsAnalyzer({
      repo: "mono",
      root: "packages/web",
      files: {
        "packages/web/package.json": '{ "name": "web" }\n',
        "packages/web/.github/workflows/ci.yml": "on: push\njobs:\n  a:\n    runs-on: x\n",
      },
    });
    expect(result).toEqual({ facts: [], warnings: [] });
  });

  // Requirement 4's literal-prefix rule, directly.
  describe("coversRoot", () => {
    it("treats a filter without globs as an exact path, never a partial folder name", () => {
      expect(coversRoot(["packages/w"], "packages/web")).toBe(false);
      expect(coversRoot(["packages/web"], "packages/web")).toBe(true);
      expect(coversRoot(["packages/web/package.json"], "packages/web")).toBe(true);
    });

    it("covers everything with no filters, and the repo root always", () => {
      expect(coversRoot([], "packages/web")).toBe(true);
      expect(coversRoot([], "")).toBe(true);
      expect(coversRoot(["docs/**"], "")).toBe(true);
    });

    it("matches a filter whose literal prefix is a prefix of `<root>/`", () => {
      expect(coversRoot(["packages/web/**"], "packages/web")).toBe(true);
      expect(coversRoot(["packages/*/src/**"], "packages/web")).toBe(true);
      expect(coversRoot(["**/*.ts"], "packages/web")).toBe(true);
      expect(coversRoot(["packages/we?/**"], "packages/web")).toBe(true);
      expect(coversRoot(["packages/[wc]*/**"], "packages/checkout-api")).toBe(true);
      expect(coversRoot(["packages/+(web|api)/**"], "packages/checkout-api")).toBe(true);
      expect(coversRoot(["packages/web"], "packages/web")).toBe(true);
    });

    it("matches a filter whose literal prefix starts with `<root>/`", () => {
      expect(coversRoot(["packages/web/src/**"], "packages/web")).toBe(true);
      expect(coversRoot(["packages/web/README.md"], "packages/web")).toBe(true);
    });

    it("needs any one filter to match", () => {
      expect(coversRoot(["docs/**", "packages/web/**"], "packages/web")).toBe(true);
      expect(coversRoot(["docs/**", "packages/web/**"], "packages/checkout-api")).toBe(false);
    });

    it("does not match sibling folders that share a name prefix", () => {
      expect(coversRoot(["packages/web/**"], "packages/web-admin")).toBe(false);
      expect(coversRoot(["packages/web-admin/**"], "packages/web")).toBe(false);
      expect(coversRoot(["packages/we?/**"], "packages/checkout-api")).toBe(false);
      expect(coversRoot(["docs/**"], "packages/web")).toBe(false);
    });
  });
});

describe("workflowsAnalyzer: malformed and ignored files", () => {
  // AC: Given fixtures/edge-cases/broken-workflows: invalid YAML, a file with no `jobs`,
  // and a YAML list each give one warning citing the file and no fact;
  // nested/deep.yml and notes.md are ignored.
  it("warns once per broken file and still reads the valid one", () => {
    const result = run("broken-workflows");
    expect(result.facts).toEqual([
      {
        kind: "workflow",
        name: ".github/workflows/ok.yml",
        path: ".github/workflows/ok.yml",
        triggers: ["push"],
        jobs: ["build"],
        source: { repo: "broken-workflows", path: ".github/workflows/ok.yml" },
      },
    ]);
    // Exactly one warning each for invalid.yml, list.yaml and no-jobs.yml; none for
    // nested/deep.yml or notes.md.
    expect(warnedFiles(result)).toEqual([
      ["broken-workflows", ".github/workflows/invalid.yml"],
      ["broken-workflows", ".github/workflows/list.yaml"],
      ["broken-workflows", ".github/workflows/no-jobs.yml"],
    ]);
    for (const w of result.warnings) expect(w.message.trim()).not.toBe("");
  });

  // Requirement 3, inline: each malformed shape gives one warning and no fact.
  it.each([
    ["an empty file", ""],
    ["a comment-only file", "# nothing yet\n"],
    ["a scalar", "just a string\n"],
    ["a file without `on`", "name: No trigger\njobs:\n  a:\n    runs-on: x\n"],
    ["a file without `jobs`", "name: No jobs\non: push\n"],
    ["unterminated flow syntax", "on: [push\njobs:\n  a:\n    runs-on: x\n"],
    ["a tab-indented file", "on: push\njobs:\n\ta:\n\t\truns-on: x\n"],
  ])("warns about %s", (_label, yaml) => {
    const result = single(yaml, "", ".github/workflows/bad.yml");
    expect(result.facts).toEqual([]);
    expect(warnedFiles(result)).toEqual([["r", ".github/workflows/bad.yml"]]);
  });

  it("never throws on odd input", () => {
    for (const yaml of ["on:\njobs:\n", "{", "- - -", "on: push\njobs: 3\n", "\u0000"]) {
      expect(() => single(yaml)).not.toThrow();
    }
  });
});

describe("isWorkflowPath", () => {
  it("accepts .yml and .yaml directly in .github/workflows at the repo root", () => {
    expect(isWorkflowPath(".github/workflows/ci.yml")).toBe(true);
    expect(isWorkflowPath(".github/workflows/x.yaml")).toBe(true);
    expect(isWorkflowPath(".github/workflows/checkout-api.yml")).toBe(true);
  });

  it("rejects subfolders, package-level folders and other extensions", () => {
    for (const p of [
      ".github/workflows/nested/deep.yml",
      "packages/a/.github/workflows/ci.yml",
      ".github/workflows/notes.md",
      ".github/workflows/ci.yml.bak",
      ".github/workflow/ci.yml",
      "github/workflows/ci.yml",
      ".github/ci.yml",
      "ci.yml",
    ]) {
      expect(isWorkflowPath(p), p).toBe(false);
    }
  });
});

describe("workflowsAnalyzer contract", () => {
  it("is registered as `workflows`", () => {
    expect(analyzers.workflows).toBe(workflowsAnalyzer);
  });

  // AC: The analyzer passes the contract test (pure, deterministic, cites files in
  // `files`); workflow files are allowed outside a monorepo service's root.
  it("passes the contract on every fixture repo and service root", () => {
    const inputs: RepoFiles[] = allFixtureRepos().flatMap((r) =>
      [...new Set(["", ...discoverServices(r).services.map((s) => s.root)])].map((root) => ({
        repo: r.metadata.name,
        root,
        files: r.files,
      })),
    );
    // Guard: the storefront package roots (facts outside root) are among the inputs.
    expect(inputs.filter((i) => i.repo === "storefront").map((i) => i.root)).toEqual([
      "",
      "packages/cart-widget",
      "packages/checkout-api",
      "packages/web",
    ]);
    for (const input of inputs) {
      expect(contractViolations(workflowsAnalyzer, input), `${input.repo} "${input.root}"`).toEqual(
        [],
      );
    }
  });
});
