import { describe, expect, it } from "vitest";
import type { Fact } from "@catalog/shared";
import { normalizePackageName, resolveInternalDependencies } from "./resolve";

const src = { repo: "r", path: "manifest" };
const pkg = (name: string, ecosystem: "npm" | "pypi" | "go" = "npm"): Fact => ({
  kind: "package",
  name,
  ecosystem,
  source: src,
});
const dep = (name: string, ecosystem: "npm" | "pypi" | "go" = "npm"): Fact => ({
  kind: "dependency",
  name,
  version: null,
  ecosystem,
  scope: "runtime",
  source: src,
});

describe("resolveInternalDependencies", () => {
  it("links a dependency to the service that publishes it", () => {
    const edges = resolveInternalDependencies([
      { id: "web", facts: [pkg("@acme/web"), dep("@acme/ui-kit"), dep("react")] },
      { id: "ui-kit", facts: [pkg("@acme/ui-kit"), dep("react")] },
    ]);
    expect(edges.map((e) => [e.from, e.to, e.dependency.name])).toEqual([
      ["web", "ui-kit", "@acme/ui-kit"],
    ]);
  });

  it("normalizes Python names (PEP 503) but not across ecosystems", () => {
    const edges = resolveInternalDependencies([
      { id: "pipelines", facts: [dep("Acme_PyCommon", "pypi"), dep("acme-pycommon", "npm")] },
      { id: "pycommon", facts: [pkg("acme-pycommon", "pypi")] },
    ]);
    expect(edges.map((e) => [e.from, e.to, e.dependency.ecosystem])).toEqual([
      ["pipelines", "pycommon", "pypi"],
    ]);
  });

  it("ignores self-dependencies and de-duplicates edges", () => {
    const edges = resolveInternalDependencies([
      { id: "a", facts: [pkg("a"), dep("a"), dep("b"), { ...dep("b"), scope: "dev" } as Fact] },
      { id: "b", facts: [pkg("b")] },
    ]);
    expect(edges.map((e) => `${e.from}->${e.to}`)).toEqual(["a->b"]);
  });

  it("normalizePackageName leaves npm and Go names alone", () => {
    expect(normalizePackageName("npm", "@Acme/UI_Kit")).toBe("@Acme/UI_Kit");
    expect(normalizePackageName("pypi", "Acme__Py.Common")).toBe("acme-py-common");
  });
});
