import { describe, expect, it } from "vitest";
import type { Graph } from "./dto";
import { focusGraph } from "./graph";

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
