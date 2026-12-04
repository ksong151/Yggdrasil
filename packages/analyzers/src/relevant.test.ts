import { describe, expect, it } from "vitest";
import { acmeRepos, allFixtureRepos } from "../test/fixtures";
import { analyzeOrg } from "./pipeline";
import { FILE_RULES_VERSION, fileNeed } from "./relevant";
import { workflowsAnalyzer } from "./workflows";
import { discoverServices } from "./discovery";

/** What a sync keeps: needed files, with "" for path-only ones. */
function onlyRelevant(files: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [path, content] of Object.entries(files)) {
    const need = fileNeed(path);
    if (need) out[path] = need === "content" ? content : "";
  }
  return out;
}

describe("fileNeed", () => {
  it("needs the contents of CODEOWNERS, manifests, workspace files and Markdown", () => {
    for (const p of [
      ".github/CODEOWNERS",
      "CODEOWNERS",
      "docs/CODEOWNERS",
      "package.json",
      "packages/api/pyproject.toml",
      "svc/go.mod",
      "pnpm-workspace.yaml",
      "README.md",
      "docs/runbook.MDX",
    ]) {
      expect(fileNeed(p), p).toBe("content");
    }
  });

  it("needs only the paths of source files and tsconfig.json", () => {
    for (const p of ["src/index.ts", "app/page.tsx", "main.go", "x/y.py", "tsconfig.json"]) {
      expect(fileNeed(p), p).toBe("path");
    }
  });

  it("skips everything else, including vendored and build folders", () => {
    for (const p of [
      "logo.png",
      "src/CODEOWNERS",
      "node_modules/pkg/package.json",
      "dist/README.md",
      "vendor/x/go.mod",
      "Makefile",
    ]) {
      expect(fileNeed(p), p).toBeNull();
    }
  });

  it("gives the same analysis for every fixture as reading every file", () => {
    const full = analyzeOrg(allFixtureRepos());
    const trimmed = analyzeOrg(
      allFixtureRepos().map((r) => ({ ...r, files: onlyRelevant(r.files) })),
    );
    expect(trimmed).toEqual(full);
  });

  it("actually drops files from the acme fixtures", () => {
    const all = acmeRepos().flatMap((r) => Object.keys(r.files));
    const kept = acmeRepos().flatMap((r) => Object.keys(onlyRelevant(r.files)));
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.length).toBeLessThan(all.length);
  });
});

// Spec 05, "File selection".
describe("fileNeed for GitHub Actions workflows", () => {
  // AC: fileNeed(".github/workflows/ci.yml") and (".github/workflows/x.yaml") are "content".
  it("needs the contents of workflow files", () => {
    expect(fileNeed(".github/workflows/ci.yml")).toBe("content");
    expect(fileNeed(".github/workflows/x.yaml")).toBe("content");
  });

  // AC: (".github/workflows/nested/x.yml") and ("packages/a/.github/workflows/ci.yml")
  // are not "content".
  it("doesn't need workflow-looking files GitHub ignores", () => {
    expect(fileNeed(".github/workflows/nested/x.yml")).not.toBe("content");
    expect(fileNeed("packages/a/.github/workflows/ci.yml")).not.toBe("content");
    // Other YAML stays unneeded, as before.
    expect(fileNeed(".github/dependabot.yml")).toBeNull();
    expect(fileNeed("docker-compose.yaml")).toBeNull();
  });

  // AC: FILE_RULES_VERSION is 2.
  it("bumps the rules version so repos synced under version 1 are refetched", () => {
    expect(FILE_RULES_VERSION).toBe(2);
  });

  // AC: analyzing only needed files still equals analyzing all files on every fixture.
  it("gives the same workflow facts and warnings from only the needed files", () => {
    for (const r of allFixtureRepos()) {
      for (const root of new Set(["", ...discoverServices(r).services.map((s) => s.root)])) {
        const repo = r.metadata.name;
        expect(
          workflowsAnalyzer({ repo, root, files: onlyRelevant(r.files) }),
          `${repo} "${root}"`,
        ).toEqual(workflowsAnalyzer({ repo, root, files: r.files }));
      }
    }
  });

  it("keeps workflow facts in the trimmed org analysis (the equality isn't vacuous)", () => {
    const trimmed = analyzeOrg(
      allFixtureRepos().map((r) => ({ ...r, files: onlyRelevant(r.files) })),
    );
    const workflows = (slug: string) =>
      trimmed.services
        .find((s) => s.slug === slug)
        ?.facts.filter((f) => f.kind === "workflow")
        .map((f) => f.source.path);
    expect(workflows("storefront-web")).toEqual([
      ".github/workflows/ci.yml",
      ".github/workflows/release.yml",
    ]);
    expect(workflows("checkout-api")).toEqual([
      ".github/workflows/checkout-api.yml",
      ".github/workflows/release.yml",
    ]);
    expect(workflows("inventory-service")).toEqual([".github/workflows/ci.yaml"]);
    // The broken files still warn after trimming.
    const broken = trimmed.services.find((s) => s.slug === "broken-workflows");
    expect(
      broken?.warnings
        .map((w) => w.source.path)
        .filter((p) => p.startsWith(".github/"))
        .sort(),
    ).toEqual([
      ".github/workflows/invalid.yml",
      ".github/workflows/list.yaml",
      ".github/workflows/no-jobs.yml",
    ]);
  });
});
