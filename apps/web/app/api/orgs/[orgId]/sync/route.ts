import { enqueueSync, orgExists, orgInstallationId } from "@catalog/db";
import { SyncQueuedSchema } from "@catalog/shared";
import { errorResponse, requireMember, requireUser } from "../../../../../lib/api";

/** Queue a GitHub sync of the org; the worker (`pnpm worker`) runs it. */
export async function POST(_req: Request, ctx: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await ctx.params;
  const user = await requireUser();
  if (user instanceof Response) return user;
  if (!(await orgExists(orgId))) return errorResponse(404, "org not found");
  const member = await requireMember(user, orgId);
  if (member instanceof Response) return member;

  const installationId = await orgInstallationId(orgId);
  if (!installationId)
    return errorResponse(409, "org is not connected to a GitHub App installation");
  const job = await enqueueSync(installationId, "api");
  return Response.json(SyncQueuedSchema.parse({ jobId: job.id, alreadyQueued: !job.created }), {
    status: 202,
  });
}
