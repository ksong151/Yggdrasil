import { beforeEach, describe, expect, it, vi } from "vitest";
import { db, params, signedIn, signedOut } from "../../../../../test/api-mocks";

vi.mock("@catalog/db", async () => (await import("../../../../../test/api-mocks")).db);
vi.mock("../../../../../lib/session", async () => ({
  getSessionUser: async () => (await import("../../../../../test/api-mocks")).session.user,
}));

const { POST } = await import("./route");
const call = (orgId = "acme") =>
  POST(
    new Request(`http://localhost/api/orgs/${orgId}/sync`, { method: "POST" }),
    params({ orgId }),
  );

describe("POST /api/orgs/:orgId/sync", () => {
  beforeEach(() => {
    signedIn();
    db.enqueueSync.mockClear();
  });

  it("returns 401 without a session", async () => {
    signedOut();
    expect((await call()).status).toBe(401);
    expect(db.enqueueSync).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown org", async () => {
    expect((await call("nope")).status).toBe(404);
    expect(db.enqueueSync).not.toHaveBeenCalled();
  });

  it("returns 403 for an org the user isn't a member of", async () => {
    expect((await call("globex")).status).toBe(403);
    expect(db.enqueueSync).not.toHaveBeenCalled();
  });

  it("returns 409 when the org isn't connected to GitHub", async () => {
    db.orgInstallationId.mockResolvedValueOnce(null);
    expect((await call()).status).toBe(409);
    expect(db.enqueueSync).not.toHaveBeenCalled();
  });

  it("queues a sync of the org's installation and returns 202", async () => {
    const res = await call();
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ jobId: "job1", alreadyQueued: false });
    expect(db.enqueueSync).toHaveBeenCalledWith("7", "api");
  });
});
