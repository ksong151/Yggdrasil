import { describe, expect, it } from "vitest";
import type { Fact } from "@catalog/shared";
import { stackAnalyzer } from "./stack";
import { repoByName } from "../test/fixtures";

const run = (repo: string, root = "") =>
  stackAnalyzer({ repo, root, files: repoByName(repo).files });
const pick = (facts: Fact[], kind: Fact["kind"]) =>
  facts
    .filter((f) => f.kind === kind)
    .map((f) => ("value" in f ? f.value : "name" in f ? f.name : ""));

describe("stackAnalyzer", () => {
  it("detects TypeScript + Next.js and lists npm dependencies for a monorepo package", () => {
    const { facts, warnings } = run("storefront", "packages/web");
    expect(warnings).toEqual([]);
    expect(pick(facts, "language")).toEqual(["TypeScript"]);
    expect(pick(facts, "framework")).toEqual(["Next.js"]);
    expect(pick(facts, "package")).toEqual(["@acme/storefront-web"]);
    expect(facts).toContainEqual({
      kind: "dependency",
      name: "@acme/ui-kit",
      version: "workspace:^",
      ecosystem: "npm",
      scope: "runtime",
      source: { repo: "storefront", path: "packages/web/package.json" },
    });
    expect(facts).toContainEqual(
      expect.objectContaining({ kind: "dependency", name: "vitest", scope: "dev" }),
    );
  });

  it("detects JavaScript + Express when there is no TypeScript", () => {
    const { facts } = run("legacy-reports");
    expect(pick(facts, "language")).toEqual(["JavaScript"]);
    expect(pick(facts, "framework")).toEqual(["Express"]);
  });

  it("reads PEP 621 pyproject dependencies, stripping extras and markers", () => {
    const { facts } = run("recommendations");
    expect(pick(facts, "language")).toEqual(["Python"]);
    expect(pick(facts, "framework")).toEqual(["FastAPI"]);
    expect(pick(facts, "dependency")).toEqual([
      "pytest",
      "acme-pycommon",
      "fastapi",
      "numpy",
      "uvicorn",
    ]);
  });

  it("reads poetry dependencies and skips the python version pin", () => {
    const deps = run("data-pipelines").facts.filter((f) => f.kind === "dependency");
    expect(deps.map((d) => (d.kind === "dependency" ? [d.name, d.scope] : null))).toEqual([
      ["pytest", "dev"],
      ["acme_pycommon", "runtime"],
      ["pandas", "runtime"],
      ["sqlalchemy", "runtime"],
    ]);
  });

  it("reads go.mod require blocks and single-line requires", () => {
    expect(pick(run("inventory-service").facts, "framework")).toEqual(["chi"]);
    const shipping = run("shipping-service").facts;
    expect(pick(shipping, "language")).toEqual(["Go"]);
    expect(pick(shipping, "framework")).toEqual(["Gin"]);
    expect(pick(shipping, "package")).toEqual(["github.com/acme-outfitters/shipping-service"]);
    expect(pick(shipping, "dependency")).toEqual([
      "github.com/acme-outfitters/go-platform",
      "github.com/gin-gonic/gin",
    ]);
  });

  it("warns about every malformed manifest and falls back to the extension tally", () => {
    const { facts, warnings } = run("broken-manifests");
    expect(facts).toEqual([]);
    expect(warnings.map((w) => w.source.path)).toEqual([
      "package.json",
      "pyproject.toml",
      "go.mod",
    ]);
    expect(warnings[0]?.message).toMatch(/^package.json: invalid JSON/);
  });

  it("uses the extension tally when there is no manifest", () => {
    const { facts } = stackAnalyzer({
      repo: "r",
      root: "",
      files: { "a.py": "", "b.py": "", "c.go": "", "node_modules/x/y.js": "" },
    });
    expect(facts).toEqual([
      { kind: "language", value: "Python", source: { repo: "r", path: "a.py" } },
    ]);
  });

  it("returns nothing for an empty repo", () => {
    expect(run("empty-repo")).toEqual({ facts: [], warnings: [] });
  });
});
