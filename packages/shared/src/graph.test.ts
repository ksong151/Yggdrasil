import { describe, expect, it } from "vitest";
import type { Graph } from "./dto";
import { blastRadius, focusGraph } from "./graph";

const node = (id: string) => ({ id, name: id, language: null, owners: [] });
const edge = (source: string, target: string) => ({ id: `${source}->${target}`, source, target });
// web -> ui-kit, web -> api, admin -> ui-kit, api -> common
const graph: Graph = {
  nodes: ["web", "ui-kit", "api", "admin", "common", "lonely"].map(node),
  edges: [
    edge("web", "ui-kit"),
    edge("web", "api"),
    edge("admin", "ui-kit"),
    edge("api", "common"),
  ],
};
const ids = (g: Graph) => g.nodes.map((n) => n.id).sort();

describe("focusGraph", () => {
  it("keeps direct neighbors in both directions at depth 1", () => {
    const g = focusGraph(graph, "ui-kit", 1);
    expect(ids(g)).toEqual(["admin", "ui-kit", "web"]);
    expect(g.edges.map((e) => e.id).sort()).toEqual(["admin->ui-kit", "web->ui-kit"]);
  });

  it("expands one hop per depth level", () => {
    expect(ids(focusGraph(graph, "ui-kit", 2))).toEqual(["admin", "api", "ui-kit", "web"]);
    expect(ids(focusGraph(graph, "ui-kit", 3))).toEqual([
      "admin",
      "api",
      "common",
      "ui-kit",
      "web",
    ]);
  });

  it("returns just the node for an isolated service, and nothing for an unknown id", () => {
    expect(focusGraph(graph, "lonely", 2)).toEqual({ nodes: [node("lonely")], edges: [] });
    expect(focusGraph(graph, "nope", 1)).toEqual({ nodes: [], edges: [] });
  });
});

describe("blastRadius (spec 06)", () => {
  const e = (from: string, to: string) => ({ from, to });
  const names = new Map([
    ["acme.web", "web"],
    ["acme.checkout-api", "checkout-api"],
    ["acme.node-common", "node-common"],
    ["acme.alpha", "alpha"],
    ["acme.zeta", "zeta"],
    ["acme.top", "top"],
  ]);

  it("lists direct dependents, then transitive ones with the service in between", () => {
    const edges = [e("acme.web", "acme.checkout-api"), e("acme.checkout-api", "acme.node-common")];
    expect(blastRadius("acme.node-common", edges, names)).toEqual([
      { id: "acme.checkout-api", name: "checkout-api", depth: 1, via: null },
      {
        id: "acme.web",
        name: "web",
        depth: 2,
        via: { id: "acme.checkout-api", name: "checkout-api" },
      },
    ]);
  });

  it("stops at cycles and never lists the service itself", () => {
    expect(blastRadius("a", [e("a", "b"), e("b", "a"), e("a", "a")], new Map())).toEqual([
      { id: "b", name: "b", depth: 1, via: null },
    ]);
  });

  it("uses the shortest path, and the first-by-name `via` when two are equally short", () => {
    const edges = [
      e("acme.zeta", "acme.node-common"),
      e("acme.alpha", "acme.node-common"),
      e("acme.top", "acme.zeta"),
      e("acme.top", "acme.alpha"),
      // A longer path to `top` doesn't change its depth.
      e("acme.top", "acme.web"),
      e("acme.web", "acme.zeta"),
    ];
    const radius = blastRadius("acme.node-common", edges, names);
    expect(radius.map((r) => [r.name, r.depth, r.via?.name ?? null])).toEqual([
      ["alpha", 1, null],
      ["zeta", 1, null],
      ["top", 2, "alpha"],
      ["web", 2, "zeta"],
    ]);
  });

  it("is empty when nothing depends on the service", () => {
    expect(blastRadius("acme.web", [e("acme.web", "acme.node-common")], names)).toEqual([]);
  });
});
