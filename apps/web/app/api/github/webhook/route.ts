// GitHub App webhook. Public by design (GitHub calls it), so the signature check
// replaces the session check, and it runs before anything else. (No lib/api import:
// that pulls in sessions, which this route never uses.)
import { disconnectInstallation, enqueueSync } from "@catalog/db";
import { GitHubWebhookPayloadSchema, WebhookResultSchema } from "@catalog/shared";
import { validSignature, webhookAction } from "../../../../lib/webhook";

/** GitHub caps webhook payloads at 25 MB; the events we use are far smaller. */
const MAX_BODY_BYTES = 5 * 1024 * 1024;

const reject = (status: 400 | 401 | 413, error: string) => Response.json({ error }, { status });

export async function POST(req: Request) {
  const secret = process.env.GITHUB_WEBHOOK_SECRET ?? "";
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES)
    return reject(413, "payload too large");
  const body = await req.text();
  if (Buffer.byteLength(body) > MAX_BODY_BYTES) return reject(413, "payload too large");
  if (!validSignature(secret, body, req.headers.get("x-hub-signature-256")))
    return reject(401, "invalid signature");

  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return reject(400, "invalid JSON");
  }
  const payload = GitHubWebhookPayloadSchema.safeParse(json);
  if (!payload.success) return reject(400, "unexpected payload");

  const action = webhookAction(req.headers.get("x-github-event"), payload.data);
  if (action?.kind === "sync") {
    await enqueueSync(action.installationId, action.reason);
    return Response.json(WebhookResultSchema.parse({ queued: true }), { status: 202 });
  }
  if (action?.kind === "disconnect") {
    await disconnectInstallation(action.installationId);
    return Response.json(WebhookResultSchema.parse({ queued: false, disconnected: true }));
  }
  return Response.json(WebhookResultSchema.parse({ queued: false }));
}
