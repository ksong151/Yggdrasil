import { describe, expect, it, vi } from "vitest";
import { db } from "../../../test/api-mocks";

vi.mock("@catalog/db", async () => (await import("../../../test/api-mocks")).db);

const { GET } = await import("./route");

describe("GET /api/health", () => {
  it("returns 200 without a session when the database answers", async () => {
    db.dbHealthy.mockResolvedValueOnce(true);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("returns 503 when the database is down", async () => {
    db.dbHealthy.mockResolvedValueOnce(false);
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "unavailable" });
  });
});
