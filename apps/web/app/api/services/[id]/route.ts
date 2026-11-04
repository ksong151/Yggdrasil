import { getService } from "@catalog/db";
import { ServiceDetailSchema } from "@catalog/shared";
import { z } from "zod";
import { errorResponse, requireMember, requireUser } from "../../../../lib/api";

const ParamsSchema = z.object({ id: z.string().min(1).max(200) });

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const parsed = ParamsSchema.safeParse(await ctx.params);
  if (!parsed.success) return errorResponse(400, "invalid id", parsed.error.issues);
  const service = await getService(parsed.data.id);
  if (!service) return errorResponse(404, "service not found");
  const member = await requireMember(user, service.orgId);
  if (member instanceof Response) return member;
  return Response.json(ServiceDetailSchema.parse(service));
}
