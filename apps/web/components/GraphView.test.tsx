import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Graph } from "@catalog/shared";
import { GraphView } from "./GraphView";

// React Flow needs real layout measurements; render its nodes and edges as plain elements.
vi.mock("@xyflow/react", () => ({
  ReactFlow: ({
    nodes,
    edges,
    onNodeClick,
  }: {
    nodes: { id: string; data: { name: string; focused: boolean } }[];
    edges: { id: string }[];
    onNodeClick: (e: unknown, n: { id: string }) => void;
  }) => (
    <div>
      {nodes.map((n) => (
        <button key={n.id} aria-pressed={n.data.focused} onClick={(e) => onNodeClick(e, n)}>
          {n.data.name}
        </button>
      ))}
      {edges.map((e) => (
        <span key={e.id} data-testid="edge">
          {e.id}
        </span>
      ))}
    </div>
  ),
  Background: () => null,
  Controls: () => null,
  Handle: () => null,
  Position: { Left: "left", Right: "right" },
}));
vi.mock("@xyflow/react/dist/style.css", () => ({}));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const node = (id: string) => ({ id, name: id, language: "Go", owners: ["@acme/platform"] });
const edge = (s: string, t: string) => ({ id: `${s}->${t}`, source: s, target: t });
// a -> b -> c, d isolated
const full: Graph = {
  nodes: ["a", "b", "c", "d"].map(node),
  edges: [edge("a", "b"), edge("b", "c")],
};

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  push.mockReset();
  fetchMock = vi.fn(async (url: string) => {
    const focus = new URL(url, "http://localhost").searchParams.get("focus");
    const g = focus === "a" ? { nodes: [node("a"), node("b")], edges: [edge("a", "b")] } : full;
    return new Response(JSON.stringify(g));
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const renderGraph = () =>
  render(<GraphView orgId="acme" initial={full} initialFocus={null} initialDepth={1} />);

describe("GraphView", () => {
  it("renders every service and every internal edge", () => {
    renderGraph();
    expect(screen.getAllByRole("button", { pressed: false }).map((b) => b.textContent)).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
    expect(screen.getAllByTestId("edge").map((e) => e.textContent)).toEqual(["a->b", "b->c"]);
    expect(screen.getByText("4 services · 2 internal dependencies")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("focuses a node on first click: refetches its neighborhood and highlights it", async () => {
    renderGraph();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "a" }));
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/orgs/acme/graph?focus=a&depth=1",
      expect.anything(),
    );
    expect(screen.getByRole("button", { name: "a", pressed: true })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "c" })).toBeNull();
    expect(screen.getByRole("link", { name: "Open service page →" }).getAttribute("href")).toBe(
      "/services/a",
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("opens the service page when the focused node is clicked again", async () => {
    renderGraph();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "a" }));
    });
    fireEvent.click(screen.getByRole("button", { name: "a" }));
    expect(push).toHaveBeenCalledWith("/services/a");
  });
});
