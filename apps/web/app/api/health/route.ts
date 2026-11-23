import { dbHealthy } from "@catalog/db";
import { HealthSchema } from "@catalog/shared";

export const dynamic = "force-dynamic";

/**
 * Public liveness/readiness check for container healthchecks and load balancers.
 * Deliberately unauthenticated and says nothing beyond up/down.
 */
export async function GET() {
  const ok = await dbHealthy();
  return Response.json(HealthSchema.parse({ status: ok ? "ok" : "unavailable" }), {
    status: ok ? 200 : 503,
  });
}
