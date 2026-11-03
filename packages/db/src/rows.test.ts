import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { analyzeOrg } from "@catalog/analyzers";
import { loadOrg } from "@catalog/analyzers/load";
import { toRows } from "./rows";

const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../fixtures");
const repos = loadOrg(path.join(fixtures, "orgs/acme"));
const build = () =>
  toRows(
    { id: "acme", name: "Acme Outfitters" },
    repos.map((r) => r.metadata),
    analyzeOrg(repos),
  );

describe("toRows", () => {
  const rows = build();

  it("creates one row per repo and per discovered service, with stable ids", () => {
    expect(rows.repos).toHaveLength(13);
    expect(rows.services).toHaveLength(15);
    expect(rows.services.find((s) => s.slug === "checkout-api")).toMatchObject({
      id: "acme.checkout-api",
      repoId: "acme/storefront",
      root: "packages/checkout-api",
      language: "TypeScript",
      framework: "Express",
    });
  });

  it("marks internal dependencies with their target service", () => {
    const dep = rows.dependencies.find(
      (d) => d.serviceId === "acme.data-pipelines" && d.name === "acme_pycommon",
    );
    expect(dep).toMatchObject({ internal: true, targetServiceId: "acme.pycommon" });
    const external = rows.dependencies.find(
      (d) => d.serviceId === "acme.data-pipelines" && d.name === "pandas",
    );
    expect(external).toMatchObject({ internal: false, targetServiceId: null });
  });

  it("keeps every owner, doc and dependency's source file", () => {
    for (const r of [...rows.owners, ...rows.docs, ...rows.dependencies]) {
      expect(r.sourcePath).toBeTruthy();
    }
    expect(rows.owners.filter((o) => o.serviceId === "acme.data-pipelines")).toEqual([
      expect.objectContaining({
        handle: "sam.okafor@example.com",
        confidence: "low",
        sourcePath: "pyproject.toml",
      }),
    ]);
  });

  it("is deterministic, so re-seeding writes the same data", () => {
    expect(build()).toEqual(rows);
  });

  it("stores analyzer warnings as warning facts", () => {
    const warnings = rows.facts.filter((f) => f.kind === "warning");
    expect(warnings.map((w) => [w.serviceId, w.sourcePath])).toEqual([
      ["acme.data-pipelines", "package.json"],
      ["acme.legacy-reports", "CODEOWNERS"],
    ]);
  });
});
