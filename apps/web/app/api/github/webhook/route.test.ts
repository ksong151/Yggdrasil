import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../../../../test/api-mocks";

vi.mock("@catalog/db", async () => (await import("../../../../test/api-mocks")).db);

const { POST } = await import("./route");
const SECRET = "test-webhook-secret";
const sign = (body: string, secret = SECRET) =>
  `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;

const push = JSON.stringify({
  ref: "refs/heads/main",
  repository: { default_branch: "main" },
  installation: { id: 7 },
});

function call(body: string, headers: Record<string, string>) {
  return POST(
    new Request("http://localhost/api/github/webhook", { method: "POST", body, headers }),
  );
}

describe("POST /api/github/webhook", () => {
  beforeEach(() => {
    vi.stubEnv("GITHUB_WEBHOOK_SECRET", SECRET);
    db.enqueueSync.mockClear();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("returns 401 and enqueues nothing without a signature", async () => {
    expect((await call(push, { "x-github-event": "push" })).status).toBe(401);
    expect(db.enqueueSync).not.toHaveBeenCalled();
  });

  it("returns 401 and enqueues nothing for a wrong signature", async () => {
    const res = await call(push, {
      "x-github-event": "push",
      "x-hub-signature-256": sign(push, "other-secret"),
    });
    expect(res.status).toBe(401);
    const tampered = await call(push.replace("7", "8"), {
      "x-github-event": "push",
      "x-hub-signature-256": sign(push),
    });
    expect(tampered.status).toBe(401);
    expect(db.enqueueSync).not.toHaveBeenCalled();
  });

  it("returns 401 for everything when no webhook secret is configured", async () => {
    vi.stubEnv("GITHUB_WEBHOOK_SECRET", "");
    const res = await call(push, {
      "x-github-event": "push",
      "x-hub-signature-256": sign(push, ""),
    });
    expect(res.status).toBe(401);
    expect(db.enqueueSync).not.toHaveBeenCalled();
  });

  it("queues a sync for a signed push to the default branch", async () => {
    const res = await call(push, { "x-github-event": "push", "x-hub-signature-256": sign(push) });
    expect(res.status).toBe(202);
    expect(db.enqueueSync).toHaveBeenCalledWith("7", "webhook:push");
  });

  it("ignores pushes to other branches and unrelated events", async () => {
    const branch = push.replace("refs/heads/main", "refs/heads/feature");
    const r1 = await call(branch, {
      "x-github-event": "push",
      "x-hub-signature-256": sign(branch),
    });
    const r2 = await call(push, { "x-github-event": "issues", "x-hub-signature-256": sign(push) });
    expect([r1.status, r2.status]).toEqual([200, 200]);
    expect(db.enqueueSync).not.toHaveBeenCalled();
  });

  it("queues a sync when the App is installed, but not when it's removed", async () => {
    const created = JSON.stringify({ action: "created", installation: { id: 7 } });
    const deleted = JSON.stringify({ action: "deleted", installation: { id: 7 } });
    const h = (b: string) => ({ "x-github-event": "installation", "x-hub-signature-256": sign(b) });
    expect((await call(created, h(created))).status).toBe(202);
    expect((await call(deleted, h(deleted))).status).toBe(200);
    expect(db.enqueueSync).toHaveBeenCalledTimes(1);
  });

  it("returns 400 for a signed body that isn't JSON", async () => {
    const res = await call("nope", {
      "x-github-event": "push",
      "x-hub-signature-256": sign("nope"),
    });
    expect(res.status).toBe(400);
  });
});
