// GitHub webhook signature check (X-Hub-Signature-256: HMAC-SHA256 of the raw body)
// and what each event should do.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { GitHubWebhookPayload } from "@catalog/shared";

export function validSignature(secret: string, body: string, header: string | null): boolean {
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(body).digest("hex"));
  const given = Buffer.from(header.slice("sha256=".length));
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export type WebhookAction =
  | { kind: "sync"; installationId: string; reason: string }
  | { kind: "disconnect"; installationId: string }
  | null;

/** What a (signature-checked) webhook should trigger, or null to ignore it. */
export function webhookAction(event: string | null, p: GitHubWebhookPayload): WebhookAction {
  if (!p.installation) return null;
  const installationId = String(p.installation.id);
  if (event === "push") {
    // Only the default branch feeds the catalog.
    const branch = p.repository?.default_branch;
    return branch && p.ref === `refs/heads/${branch}`
      ? { kind: "sync", installationId, reason: "webhook:push" }
      : null;
  }
  if (event === "installation" && p.action === "deleted") {
    return { kind: "disconnect", installationId };
  }
  if (event === "installation" && p.action === "suspend") return null;
  if (event === "installation" || event === "installation_repositories") {
    return { kind: "sync", installationId, reason: `webhook:${event}` };
  }
  return null;
}
