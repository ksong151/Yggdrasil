import { describe, expect, it } from "vitest";
import { servicesWhere, toGraph } from "./queries";

describe("servicesWhere", () => {
  it("scopes to the org with no filters", () => {
    expect(servicesWhere("acme", { page: 1 })).toEqual({ orgId: "acme", AND: [] });
  });

  it("searches name, description and owners case-insensitively, and ANDs filters", () => {
    expect(
      servicesWhere("acme", { q: "pay", owner: "@acme/payments", language: "Go", page: 1 }),
    ).toEqual({
      orgId: "acme",
      AND: [
        {
          OR: [
            { name: { contains: "pay", mode: "insensitive" } },
            { description: { contains: "pay", mode: "insensitive" } },
            { owners: { some: { handle: { contains: "pay", mode: "insensitive" } } } },
          ],
        },
        { owners: { some: { handle: "@acme/payments" } } },
        { language: "Go" },
      ],
    });
  });
});

describe("toGraph", () => {
  const svc = (id: string, deps: { internal: boolean; targetServiceId: string | null }[] = []) => ({
    id,
    name: id,
    language: "TypeScript",
    owners: [
      { handle: "@acme/team", confidence: "high" },
      { handle: "someone@example.com", confidence: "low" },
    ],
    dependencies: deps,
  });

  it("draws edges only for internal dependencies on known services", () => {
    const g = toGraph([
      svc("web", [
        { internal: true, targetServiceId: "ui-kit" },
        { internal: false, targetServiceId: null }, // react, from npm
        { internal: true, targetServiceId: "other-org.svc" }, // not in this graph
        { internal: true, targetServiceId: "web" }, // self
        { internal: true, targetServiceId: "ui-kit" }, // duplicate (dev + runtime)
      ]),
      svc("ui-kit"),
    ]);
    expect(g.edges).toEqual([{ id: "web->ui-kit", source: "web", target: "ui-kit" }]);
    expect(g.nodes.map((n) => n.id)).toEqual(["web", "ui-kit"]);
  });

  it("labels nodes with high-confidence owners only", () => {
    expect(toGraph([svc("web")]).nodes[0]?.owners).toEqual(["@acme/team"]);
  });
});
