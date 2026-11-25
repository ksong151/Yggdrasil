import { describe, expect, it } from "vitest";
import type { Fact } from "@catalog/shared";
import { duplicatePublishers, normalizePackageName, resolveInternalDependencies } from "./resolve";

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

describe("duplicatePublishers", () => {
  it("reports every publisher after the first (by id) for the same package", () => {
    const dups = duplicatePublishers([
      { id: "b-fork", facts: [pkg("@acme/ui-kit")] },
      { id: "a-ui-kit", facts: [pkg("@acme/ui-kit"), pkg("other")] },
      { id: "c-py", facts: [pkg("Acme_Common", "pypi")] },
      { id: "d-py", facts: [pkg("acme-common", "pypi")] },
    ]);
    expect(dups.map((d) => [d.serviceId, d.winner, d.fact.name])).toEqual([
      ["b-fork", "a-ui-kit", "@acme/ui-kit"],
      ["d-py", "c-py", "acme-common"],
    ]);
  });

  it("is empty when every package has one publisher", () => {
    expect(
      duplicatePublishers([
        { id: "a", facts: [pkg("a")] },
        { id: "b", facts: [pkg("b")] },
      ]),
    ).toEqual([]);
  });
});
