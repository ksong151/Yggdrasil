import { beforeEach, describe, expect, it, vi } from "vitest";
import { db, params, req, signedIn, signedOut } from "../../../../../test/api-mocks";

vi.mock("@catalog/db", async () => (await import("../../../../../test/api-mocks")).db);
vi.mock("../../../../../lib/session", async () => ({
  getSessionUser: async () => (await import("../../../../../test/api-mocks")).session.user,
}));

const { GET } = await import("./route");
const node = (id: string) => ({ id, name: id, language: null, owners: [] });
const edge = (s: string, t: string) => ({ id: `${s}->${t}`, source: s, target: t });
// a -> b -> c, d isolated
const graph = { nodes: ["a", "b", "c", "d"].map(node), edges: [edge("a", "b"), edge("b", "c")] };
const call = (qs = "", orgId = "acme") =>
  GET(req(`/api/orgs/${orgId}/graph${qs}`), params({ orgId }));

describe("GET /api/orgs/:orgId/graph", () => {
  beforeEach(() => {
    signedIn();
    db.getGraph.mockReset().mockResolvedValue(graph);
  });

  it("returns 401 without a session", async () => {
    signedOut();
    expect((await call()).status).toBe(401);
    expect(db.getGraph).not.toHaveBeenCalled();
  });

  it("returns 400 for a bad depth", async () => {
    expect((await call("?depth=9")).status).toBe(400);
  });

  it("returns 404 for an unknown org or focus", async () => {
    expect((await call("", "nope")).status).toBe(404);
    expect((await call("?focus=zzz")).status).toBe(404);
  });

  it("returns 403 for an org the user isn't a member of", async () => {
    expect((await call("", "globex")).status).toBe(403);
    expect(db.getGraph).not.toHaveBeenCalled();
  });

  it("returns every node and internal edge without focus", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(graph);
  });

  it("limits nodes and edges to the focus neighborhood", async () => {
    const body = await (await call("?focus=a&depth=1")).json();
    expect(body.nodes.map((n: { id: string }) => n.id)).toEqual(["a", "b"]);
    expect(body.edges.map((e: { id: string }) => e.id)).toEqual(["a->b"]);
    const deeper = await (await call("?focus=a&depth=2")).json();
    expect(deeper.nodes.map((n: { id: string }) => n.id)).toEqual(["a", "b", "c"]);
  });
});
