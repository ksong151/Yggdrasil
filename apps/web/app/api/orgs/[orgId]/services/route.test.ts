import { beforeEach, describe, expect, it, vi } from "vitest";
import { db, params, req, signedIn, signedOut } from "../../../../../test/api-mocks";

vi.mock("@catalog/db", async () => (await import("../../../../../test/api-mocks")).db);
vi.mock("../../../../../lib/session", async () => ({
  getSessionUser: async () => (await import("../../../../../test/api-mocks")).session.user,
}));

const { GET } = await import("./route");
const list = { items: [], total: 0, page: 1, pageSize: 20 };

describe("GET /api/orgs/:orgId/services", () => {
  beforeEach(() => {
    signedIn();
    db.listServices.mockReset().mockResolvedValue(list);
  });

  it("returns 401 without a session", async () => {
    signedOut();
    const res = await GET(req("/api/orgs/acme/services"), params({ orgId: "acme" }));
    expect(res.status).toBe(401);
    expect(db.listServices).not.toHaveBeenCalled();
  });

  it("returns 400 for an invalid query", async () => {
    const res = await GET(req("/api/orgs/acme/services?page=0"), params({ orgId: "acme" }));
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown org", async () => {
    const res = await GET(req("/api/orgs/nope/services"), params({ orgId: "nope" }));
    expect(res.status).toBe(404);
  });

  it("returns 403 for an org the user isn't a member of", async () => {
    const res = await GET(req("/api/orgs/globex/services"), params({ orgId: "globex" }));
    expect(res.status).toBe(403);
    expect(db.listServices).not.toHaveBeenCalled();
  });

  it("returns 200 and passes parsed search and filters to the query", async () => {
    const items = [
      {
        id: "acme.checkout-api",
        name: "checkout-api",
        description: null,
        repo: "storefront",
        language: "TypeScript",
        framework: "Express",
        owners: ["@acme/payments"],
        ci: "failing" as const,
      },
    ];
    db.listServices.mockResolvedValue({ ...list, items, total: 1 });
    const res = await GET(
      req("/api/orgs/acme/services?q=pay&language=TypeScript&owner=&page=1"),
      params({ orgId: "acme" }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ...list, items, total: 1 });
    expect(db.listServices).toHaveBeenCalledWith("acme", {
      q: "pay",
      language: "TypeScript",
      page: 1,
    });
  });

  it("passes a CI status filter through, and rejects an unknown one with 400", async () => {
    db.listServices.mockResolvedValue(list);
    const ok = await GET(req("/api/orgs/acme/services?ci=failing"), params({ orgId: "acme" }));
    expect(ok.status).toBe(200);
    expect(db.listServices).toHaveBeenCalledWith("acme", { ci: "failing", page: 1 });
    const bad = await GET(req("/api/orgs/acme/services?ci=green"), params({ orgId: "acme" }));
    expect(bad.status).toBe(400);
  });
});
