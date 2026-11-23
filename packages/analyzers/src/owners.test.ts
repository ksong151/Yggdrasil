import { describe, expect, it } from "vitest";
import { ownersAnalyzer, ownerType } from "./owners";
import { repoByName } from "../test/fixtures";

const run = (repo: string, root = "") =>
  ownersAnalyzer({ repo, root, files: repoByName(repo).files });

describe("ownersAnalyzer", () => {
  it("reads .github/CODEOWNERS with high confidence and line numbers", () => {
    expect(run("node-common").facts).toEqual([
      {
        kind: "owner",
        handle: "@acme/platform",
        ownerType: "team",
        confidence: "high",
        source: { repo: "node-common", path: ".github/CODEOWNERS", line: 1 },
      },
      {
        kind: "owner",
        handle: "@tkowalski-example",
        ownerType: "user",
        confidence: "high",
        source: { repo: "node-common", path: ".github/CODEOWNERS", line: 1 },
      },
    ]);
  });

  it("finds CODEOWNERS at the repo root and in docs/", () => {
    expect(run("ui-kit").facts.map((f) => f.source.path)).toEqual(["CODEOWNERS"]);
    expect(run("api-client").facts.map((f) => f.source.path)).toEqual(["docs/CODEOWNERS"]);
  });

  it("uses the last matching rule for a monorepo package", () => {
    const facts = run("storefront", "packages/checkout-api").facts;
    expect(facts.map((f) => (f.kind === "owner" ? f.handle : null))).toEqual([
      "@acme/payments",
      "@mrossi-example",
    ]);
    expect(facts[0]?.source).toEqual({ repo: "storefront", path: ".github/CODEOWNERS", line: 3 });
  });

  it("falls back to the catch-all rule for other monorepo packages", () => {
    const facts = run("storefront", "packages/web").facts;
    expect(facts.map((f) => (f.kind === "owner" ? f.handle : null))).toEqual(["@acme/storefront"]);
  });

  it("falls back to pyproject authors with low confidence when there is no CODEOWNERS", () => {
    expect(run("data-pipelines").facts).toEqual([
      {
        kind: "owner",
        handle: "sam.okafor@example.com",
        ownerType: "email",
        confidence: "low",
        source: { repo: "data-pipelines", path: "pyproject.toml" },
      },
    ]);
  });

  it("falls back to package.json author when no CODEOWNERS rule matches the service", () => {
    const facts = run("legacy-reports").facts;
    expect(facts).toEqual([
      {
        kind: "owner",
        handle: "dana.whitfield@example.com",
        ownerType: "email",
        confidence: "low",
        source: { repo: "legacy-reports", path: "package.json" },
      },
    ]);
  });

  it("warns about malformed CODEOWNERS lines instead of throwing", () => {
    const result = run("broken-manifests");
    expect(result.facts).toEqual([]);
    expect(result.warnings).toEqual([
      {
        source: { repo: "broken-manifests", path: "CODEOWNERS", line: 5 },
        message: '"@lonely-owner-without-pattern" looks like an owner without a file pattern',
      },
    ]);
  });

  it("returns nothing for an empty repo", () => {
    expect(run("empty-repo")).toEqual({ facts: [], warnings: [] });
  });

  it("supports package.json maintainers objects", () => {
    const result = ownersAnalyzer({
      repo: "r",
      root: "",
      files: {
        "package.json": JSON.stringify({
          name: "r",
          maintainers: [{ name: "Ana Lima", email: "ana.lima@example.com" }, "Bo Chen"],
        }),
      },
    });
    expect(result.facts.map((f) => (f.kind === "owner" ? [f.handle, f.ownerType] : null))).toEqual([
      ["ana.lima@example.com", "email"],
      ["Bo Chen", "name"],
    ]);
  });
});

describe("ownerType", () => {
  it("classifies teams, users, emails and plain names", () => {
    expect(ownerType("@acme/payments")).toBe("team");
    expect(ownerType("@jdoe")).toBe("user");
    expect(ownerType("jdoe@example.com")).toBe("email");
    expect(ownerType("Jane Doe")).toBe("name");
  });
});

describe("CODEOWNERS comments and escaping", () => {
  // Owners are matched against the service's manifest, so the service root is the file's folder.
  const owners = (codeowners: string, manifest: string) =>
    ownersAnalyzer({
      repo: "r",
      root: manifest.includes("/") ? manifest.slice(0, manifest.lastIndexOf("/")) : "",
      files: { CODEOWNERS: codeowners, [manifest]: "{}" },
    }).facts.map((f) => (f.kind === "owner" ? f.handle : null));

  it("treats \\# as a literal # in a pattern", () => {
    expect(owners("* @acme/all\n/\\#legacy/ @acme/legacy\n", "#legacy/package.json")).toEqual([
      "@acme/legacy",
    ]);
  });

  it("ignores inline comments after whitespace but keeps # inside a path", () => {
    expect(owners("* @acme/all # everyone\n", "package.json")).toEqual(["@acme/all"]);
    expect(owners("* @acme/all\npkg#2/ @acme/two\n", "pkg#2/package.json")).toEqual(["@acme/two"]);
  });

  it("would have failed before the fix: an escaped pattern no longer loses its tail", () => {
    // Old parser cut at the first "#", leaving the pattern "/\\" which matches nothing useful.
    expect(owners("/\\#legacy/ @acme/legacy\n", "#legacy/package.json")).toEqual(["@acme/legacy"]);
  });
});
