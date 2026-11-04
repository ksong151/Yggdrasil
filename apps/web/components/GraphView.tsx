"use client";

import "@xyflow/react/dist/style.css";
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Graph } from "@catalog/shared";
import { layoutGraph, NODE_HEIGHT, NODE_WIDTH, type ServiceNodeData } from "../lib/graph-layout";

function ServiceNode({ data }: NodeProps<Node<ServiceNodeData>>) {
  return (
    <div
      className={`rounded-md border bg-white px-3 py-2 shadow-sm ${
        data.focused ? "border-emerald-600 ring-2 ring-emerald-500" : "border-slate-300"
      }`}
      style={{ width: NODE_WIDTH, height: NODE_HEIGHT, borderLeft: `5px solid ${data.color}` }}
    >
      <Handle type="target" position={Position.Left} className="!bg-slate-400" />
      <div className="truncate text-sm font-medium text-slate-900">{data.name}</div>
      <div className="truncate text-xs text-slate-500">
        {data.language ?? "unknown"}
        {data.owner && ` · ${data.owner}`}
      </div>
      <Handle type="source" position={Position.Right} className="!bg-slate-400" />
    </div>
  );
}

const nodeTypes = { service: ServiceNode };

interface Props {
  orgId: string;
  initial: Graph;
  initialFocus: string | null;
  initialDepth: number;
}

export function GraphView({ orgId, initial, initialFocus, initialDepth }: Props) {
  const router = useRouter();
  const [focus, setFocus] = useState<string | null>(initialFocus);
  const [depth, setDepth] = useState(initialDepth);
  const [graph, setGraph] = useState<Graph>(initial);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState({ focus: initialFocus, depth: initialDepth });

  useEffect(() => {
    if (loaded.focus === focus && loaded.depth === depth) return;
    const params = new URLSearchParams();
    if (focus) {
      params.set("focus", focus);
      params.set("depth", String(depth));
    }
    const search = params.toString();
    window.history.replaceState(null, "", search ? `?${search}` : window.location.pathname);
    const controller = new AbortController();
    fetch(`/api/orgs/${orgId}/graph?${search}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Couldn't load the graph (${res.status})`);
        setGraph((await res.json()) as Graph);
        setLoaded({ focus, depth });
        setError(null);
      })
      .catch((err: Error) => {
        if (err.name !== "AbortError") setError(err.message);
      });
    return () => controller.abort();
  }, [orgId, focus, depth, loaded]);

  const { nodes, edges } = useMemo(() => layoutGraph(graph, focus), [graph, focus]);
  const focused = graph.nodes.find((n) => n.id === focus) ?? null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          Depth
          <select
            aria-label="Depth"
            value={depth}
            disabled={!focus}
            onChange={(e) => setDepth(Number(e.target.value))}
            className="rounded border border-slate-300 bg-white px-2 py-1 disabled:opacity-50"
          >
            {[1, 2, 3, 4, 5].map((d) => (
              <option key={d} value={d}>
                {d} {d === 1 ? "hop" : "hops"}
              </option>
            ))}
          </select>
        </label>
        {focus ? (
          <button
            onClick={() => setFocus(null)}
            className="rounded border border-slate-300 bg-white px-3 py-1 hover:bg-slate-50"
          >
            Show whole org
          </button>
        ) : (
          <span className="text-slate-500">Click a service to focus on its neighborhood.</span>
        )}
        <span className="ml-auto text-slate-500">
          {graph.nodes.length} services · {graph.edges.length} internal dependencies
        </span>
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}

      <div className="relative h-[640px] overflow-hidden rounded-lg border border-slate-200 bg-white">
        <ReactFlow
          key={`${loaded.focus}-${loaded.depth}`}
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          nodesConnectable={false}
          nodesDraggable={false}
          fitView
          fitViewOptions={{ padding: 0.15, maxZoom: 1.1 }}
          proOptions={{ hideAttribution: true }}
          onNodeClick={(_, node) =>
            node.id === focus ? router.push(`/services/${node.id}`) : setFocus(node.id)
          }
        >
          <Background gap={20} color="#e2e8f0" />
          <Controls showInteractive={false} />
        </ReactFlow>
        {focused && (
          <div className="absolute top-3 right-3 w-64 rounded-md border border-emerald-200 bg-white p-4 shadow">
            <div className="font-semibold">{focused.name}</div>
            <div className="text-sm text-slate-600">
              {focused.owners.length > 0 ? focused.owners.join(", ") : "No owner"}
            </div>
            <Link
              href={`/services/${focused.id}`}
              className="mt-3 inline-block text-sm font-medium text-emerald-800 hover:underline"
            >
              Open service page →
            </Link>
            <p className="mt-2 text-xs text-slate-400">
              Tip: click the focused node again to open it.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
