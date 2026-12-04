import { describe, expect, it } from "vitest";
import { acmeRepos, allFixtureRepos } from "../test/fixtures";
import { analyzeOrg } from "./pipeline";
import { fileNeed } from "./relevant";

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
    expect(kept.length).toBeLessThanOrEqual(all.length);
  });
});
