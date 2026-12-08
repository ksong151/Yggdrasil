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

export interface BlastRadiusEntry {
  id: string;
  name: string;
  /** Hops on the shortest path of dependency edges to the target (1 = direct). */
  depth: number;
  /** The service it depends on next along that path; null when it is direct. */
  via: { id: string; name: string } | null;
}

/**
 * Every service that depends on `target` directly or through others (spec 06):
 * a breadth-first walk up `from -> to` dependency edges. Ties between equally
 * short paths pick the `via` whose name sorts first, so output is deterministic.
 * Sorted by depth, then name; `target` itself is never included.
 */
export function blastRadius(
  target: string,
  edges: readonly { from: string; to: string }[],
  names: ReadonlyMap<string, string>,
): BlastRadiusEntry[] {
  const nameOf = (id: string) => names.get(id) ?? id;
  const byName = (a: string, b: string) => {
    const x = nameOf(a);
    const y = nameOf(b);
    return x < y ? -1 : x > y ? 1 : a < b ? -1 : a > b ? 1 : 0;
  };
  const dependents = new Map<string, string[]>();
  // Self-edges and cycles need no special case: `seen` already holds every reached service.
  for (const e of edges) {
    dependents.set(e.to, [...(dependents.get(e.to) ?? []), e.from]);
  }
  const seen = new Set([target]);
  const result: BlastRadiusEntry[] = [];
  let frontier = [target];
  for (let depth = 1; frontier.length > 0; depth++) {
    // Each newly reached service, with the first-by-name service it was reached from.
    const reached = new Map<string, string>();
    for (const parent of [...frontier].sort(byName)) {
      for (const child of dependents.get(parent) ?? []) {
        if (!seen.has(child) && !reached.has(child)) reached.set(child, parent);
      }
    }
    for (const [id, parent] of reached) {
      seen.add(id);
      result.push({
        id,
        name: nameOf(id),
        depth,
        via: depth === 1 ? null : { id: parent, name: nameOf(parent) },
      });
    }
    frontier = [...reached.keys()];
  }
  return result.sort((a, b) => a.depth - b.depth || byName(a.id, b.id));
}
