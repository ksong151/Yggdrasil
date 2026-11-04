import { listServices, orgExists } from "@catalog/db";
import { ServiceListSchema, ServicesQuerySchema } from "@catalog/shared";
import { errorResponse, parseQuery, requireMember, requireUser } from "../../../../../lib/api";

export async function GET(req: Request, ctx: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await ctx.params;
  const user = await requireUser();
  if (user instanceof Response) return user;
  const query = parseQuery(ServicesQuerySchema, req.url);
  if (query instanceof Response) return query;
  if (!(await orgExists(orgId))) return errorResponse(404, "org not found");
  const member = await requireMember(user, orgId);
  if (member instanceof Response) return member;
  return Response.json(ServiceListSchema.parse(await listServices(orgId, query)));
}
