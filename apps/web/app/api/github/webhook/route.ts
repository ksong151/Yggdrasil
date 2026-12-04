// GitHub App webhook. Public by design (GitHub calls it), so the signature check
// replaces the session check, and it runs before anything else. (No lib/api import:
// that pulls in sessions, which this route never uses.)
import { enqueueSync } from "@catalog/db";
import { validSignature, webhookSync } from "../../../../lib/webhook";

const MAX_BODY_BYTES = 5 * 1024 * 1024;

export async function POST(req: Request) {
  const secret = process.env.GITHUB_WEBHOOK_SECRET ?? "";
  const body = await req.text();
  if (
    body.length > MAX_BODY_BYTES ||
    !validSignature(secret, body, req.headers.get("x-hub-signature-256"))
  )
    return Response.json({ error: "invalid signature" }, { status: 401 });

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return Response.json({ error: "invalid JSON" }, { status: 400 });
  }
  const action = webhookSync(req.headers.get("x-github-event"), payload);
  if (!action) return Response.json({ queued: false });
  await enqueueSync(action.installationId, action.reason);
  return Response.json({ queued: true }, { status: 202 });
}
