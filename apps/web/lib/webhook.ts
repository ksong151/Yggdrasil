// GitHub webhook signature check (X-Hub-Signature-256: HMAC-SHA256 of the raw body).
import { createHmac, timingSafeEqual } from "node:crypto";

export function validSignature(secret: string, body: string, header: string | null): boolean {
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(body).digest("hex"));
  const given = Buffer.from(header.slice("sha256=".length));
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export interface WebhookAction {
  installationId: string;
  reason: string;
}

/** The sync a webhook should trigger, or null to ignore it. */
export function webhookSync(event: string | null, payload: unknown): WebhookAction | null {
  const p = (payload ?? {}) as {
    installation?: { id?: unknown };
    ref?: unknown;
    action?: unknown;
    repository?: { default_branch?: unknown };
  };
  const id = p.installation?.id;
  if (typeof id !== "number") return null;
  const installationId = String(id);
  if (event === "push") {
    // Only the default branch feeds the catalog.
    const branch = p.repository?.default_branch;
    return typeof branch === "string" && p.ref === `refs/heads/${branch}`
      ? { installationId, reason: "webhook:push" }
      : null;
  }
  if (event === "installation" || event === "installation_repositories") {
    return p.action === "deleted" || p.action === "suspend"
      ? null
      : { installationId, reason: `webhook:${event}` };
  }
  return null;
}
