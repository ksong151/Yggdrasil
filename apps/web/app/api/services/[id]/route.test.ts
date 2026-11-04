import { beforeEach, describe, expect, it, vi } from "vitest";
import { db, params, req, signedIn, signedOut } from "../../../../test/api-mocks";
import { checkoutApi } from "../../../../test/service-fixture";

vi.mock("@catalog/db", async () => (await import("../../../../test/api-mocks")).db);
vi.mock("../../../../lib/session", async () => ({
  getSessionUser: async () => (await import("../../../../test/api-mocks")).session.user,
}));

const { GET } = await import("./route");

describe("GET /api/services/:id", () => {
  beforeEach(() => {
    signedIn();
    db.getService
      .mockReset()
      .mockImplementation(async (id: string) =>
        id === checkoutApi.id
          ? checkoutApi
          : id === "globex.x"
            ? { ...checkoutApi, id, orgId: "globex" }
            : null,
      );
  });

  it("returns 401 without a session", async () => {
    signedOut();
    const res = await GET(
      req("/api/services/acme.checkout-api"),
      params({ id: "acme.checkout-api" }),
    );
    expect(res.status).toBe(401);
    expect(db.getService).not.toHaveBeenCalled();
  });

  it("returns 400 for an over-long id", async () => {
    const id = "x".repeat(201);
    expect((await GET(req(`/api/services/${id}`), params({ id }))).status).toBe(400);
  });

  it("returns 404 for an unknown id", async () => {
    expect((await GET(req("/api/services/acme.nope"), params({ id: "acme.nope" }))).status).toBe(
      404,
    );
  });

  it("returns 403 for a service in another org", async () => {
    expect((await GET(req("/api/services/globex.x"), params({ id: "globex.x" }))).status).toBe(403);
  });

  it("returns 200 with owners, dependencies, docs and sources", async () => {
    const res = await GET(
      req("/api/services/acme.checkout-api"),
      params({ id: "acme.checkout-api" }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual(checkoutApi);
    expect(body.sources.map((s: { path: string }) => s.path)).toContain(".github/CODEOWNERS");
  });
});
