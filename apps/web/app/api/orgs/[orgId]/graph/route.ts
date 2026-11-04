import { getGraph, orgExists } from "@catalog/db";
import { focusGraph, GraphQuerySchema, GraphSchema } from "@catalog/shared";
import { errorResponse, parseQuery, requireMember, requireUser } from "../../../../../lib/api";

export async function GET(req: Request, ctx: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await ctx.params;
  const user = await requireUser();
  if (user instanceof Response) return user;
  const query = parseQuery(GraphQuerySchema, req.url);
  if (query instanceof Response) return query;
  if (!(await orgExists(orgId))) return errorResponse(404, "org not found");
  const member = await requireMember(user, orgId);
  if (member instanceof Response) return member;

  const graph = await getGraph(orgId);
  if (!query.focus) return Response.json(GraphSchema.parse(graph));
  if (!graph.nodes.some((n) => n.id === query.focus))
    return errorResponse(404, "focus service not found");
  return Response.json(GraphSchema.parse(focusGraph(graph, query.focus, query.depth)));
}
