import { describe, expect, it } from "vitest";
import type { Graph } from "@catalog/shared";
import { layoutGraph } from "./graph-layout";

const node = (id: string, language: string | null = "Go") => ({
  id,
  name: id,
  language,
  owners: ["@acme/platform"],
});
const graph: Graph = {
  nodes: [node("inventory"), node("shipping"), node("go-platform"), node("pycommon", "Python")],
  edges: [
    { id: "inventory->go-platform", source: "inventory", target: "go-platform" },
    { id: "shipping->go-platform", source: "shipping", target: "go-platform" },
  ],
};

describe("layoutGraph", () => {
  it("renders one node per service and one edge per internal dependency", () => {
    const { nodes, edges } = layoutGraph(graph, null);
    expect(nodes.map((n) => n.id)).toEqual(["inventory", "shipping", "go-platform", "pycommon"]);
    expect(edges.map((e) => [e.source, e.target])).toEqual([
      ["inventory", "go-platform"],
      ["shipping", "go-platform"],
    ]);
  });

  it("lays dependents out to the left of what they depend on", () => {
    const { nodes } = layoutGraph(graph, null);
    const x = Object.fromEntries(nodes.map((n) => [n.id, n.position.x]));
    expect(x.inventory).toBeLessThan(x["go-platform"]!);
    expect(x.shipping).toBeLessThan(x["go-platform"]!);
  });

  it("marks the focused node and animates its edges", () => {
    const { nodes, edges } = layoutGraph(graph, "inventory");
    expect(nodes.filter((n) => n.data.focused).map((n) => n.id)).toEqual(["inventory"]);
    expect(edges.find((e) => e.source === "inventory")?.animated).toBe(true);
    expect(edges.find((e) => e.source === "shipping")?.animated).toBe(false);
  });

  it("colors nodes by language", () => {
    const { nodes } = layoutGraph(graph, null);
    expect(nodes.find((n) => n.id === "pycommon")?.data.color).toBe("#16a34a");
  });
});
