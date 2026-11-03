// Turns an API graph into positioned React Flow nodes and edges (dagre, left to right).
import { Graph as DagreGraph, layout } from "@dagrejs/dagre";
import type { Edge, Node } from "@xyflow/react";
import type { Graph } from "@catalog/shared";

export const NODE_WIDTH = 190;
export const NODE_HEIGHT = 56;

const LANGUAGE_COLORS: Record<string, string> = {
  TypeScript: "#2563eb",
  JavaScript: "#ca8a04",
  Python: "#16a34a",
  Go: "#0891b2",
};

export interface ServiceNodeData extends Record<string, unknown> {
  name: string;
  language: string | null;
  owner: string | null;
  focused: boolean;
  color: string;
}

export function layoutGraph(
  graph: Graph,
  focus: string | null,
): { nodes: Node<ServiceNodeData>[]; edges: Edge[] } {
  const g = new DagreGraph();
  // Dependents on the left, the things they depend on to the right.
  g.setGraph({ rankdir: "LR", nodesep: 28, ranksep: 90, marginx: 20, marginy: 20 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const n of graph.nodes) g.setNode(n.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  for (const e of graph.edges) g.setEdge(e.source, e.target);
  layout(g);

  const nodes = graph.nodes.map((n): Node<ServiceNodeData> => {
    const pos = g.node(n.id);
    return {
      id: n.id,
      type: "service",
      position: { x: (pos?.x ?? 0) - NODE_WIDTH / 2, y: (pos?.y ?? 0) - NODE_HEIGHT / 2 },
      data: {
        name: n.name,
        language: n.language,
        owner: n.owners[0] ?? null,
        focused: n.id === focus,
        color: LANGUAGE_COLORS[n.language ?? ""] ?? "#64748b",
      },
    };
  });
  const edges = graph.edges.map((e): Edge => ({
    id: e.id,
    source: e.source,
    target: e.target,
    animated: focus !== null && (e.source === focus || e.target === focus),
    style: { stroke: "#94a3b8", strokeWidth: 1.5 },
  }));
  return { nodes, edges };
}
