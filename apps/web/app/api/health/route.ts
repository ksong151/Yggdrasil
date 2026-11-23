import { dbHealthy } from "@catalog/db";

export const dynamic = "force-dynamic";

/**
 * Public liveness/readiness check for container healthchecks and load balancers.
 * Deliberately unauthenticated and says nothing beyond up/down.
 */
export async function GET() {
  const ok = await dbHealthy();
  return Response.json({ status: ok ? "ok" : "unavailable" }, { status: ok ? 200 : 503 });
}
