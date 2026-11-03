// Every API route (except Auth.js's own) must return 401 without a session.
// Routes are discovered automatically, so a new route can't skip this.
import { describe, expect, it, vi } from "vitest";
import { db, signedOut } from "./api-mocks";

vi.mock("@catalog/db", async () => (await import("./api-mocks")).db);
vi.mock("../lib/session", async () => ({
  getSessionUser: async () => (await import("./api-mocks")).session.user,
}));

type Handler = (
  req: Request,
  ctx: { params: Promise<Record<string, string>> },
) => Promise<Response>;
const routes = import.meta.glob<Record<string, Handler>>("../app/api/**/route.ts");
const protectedRoutes = Object.entries(routes).filter(([path]) => !path.includes("/api/auth/"));

describe("API routes without a session", () => {
  it("discovers the alpha routes", () => {
    expect(protectedRoutes.map(([p]) => p).sort()).toEqual([
      "../app/api/orgs/[orgId]/graph/route.ts",
      "../app/api/orgs/[orgId]/services/route.ts",
      "../app/api/services/[id]/route.ts",
    ]);
  });

  for (const [path, load] of protectedRoutes) {
    it(`${path} returns 401 and never queries the database`, async () => {
      signedOut();
      const mod = await load();
      const methods = ["GET", "POST", "PUT", "PATCH", "DELETE"].filter((m) => mod[m]);
      expect(methods.length).toBeGreaterThan(0);
      for (const m of methods) {
        const res = await mod[m]!(new Request("http://localhost/api/x", { method: m }), {
          params: Promise.resolve({ orgId: "acme", id: "acme.checkout-api" }),
        });
        expect(res.status).toBe(401);
      }
      for (const fn of Object.values(db)) expect(fn).not.toHaveBeenCalled();
    });
  }
});
