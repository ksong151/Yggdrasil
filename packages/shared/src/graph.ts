import type { Graph } from "./dto";

/**
 * Keep only nodes within `depth` hops of `focus` (following edges in either
 * direction) and the edges between them. Unknown focus -> empty graph.
 */
export function focusGraph(graph: Graph, focus: string, depth: number): Graph {
  if (!graph.nodes.some((n) => n.id === focus)) return { nodes: [], edges: [] };
  const neighbors = new Map<string, string[]>();
  for (const e of graph.edges) {
    neighbors.set(e.source, [...(neighbors.get(e.source) ?? []), e.target]);
    neighbors.set(e.target, [...(neighbors.get(e.target) ?? []), e.source]);
  }
  const keep = new Set([focus]);
  let frontier = [focus];
  for (let d = 0; d < depth && frontier.length > 0; d++) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const n of neighbors.get(id) ?? []) {
        if (!keep.has(n)) {
          keep.add(n);
          next.push(n);
        }
      }
    }
    frontier = next;
  }
  return {
    nodes: graph.nodes.filter((n) => keep.has(n.id)),
    edges: graph.edges.filter((e) => keep.has(e.source) && keep.has(e.target)),
  };
}
