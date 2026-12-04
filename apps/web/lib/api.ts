// Shared pieces of every API route: errors, auth, and org membership.
import { isMember } from "@catalog/db";
import type { z } from "zod";
import { getSessionUser, type SessionUser } from "./session";

export function errorResponse(
  status: 400 | 401 | 403 | 404 | 409,
  error: string,
  issues?: unknown,
) {
  return Response.json(issues === undefined ? { error } : { error, issues }, { status });
}

/** Signed-in user, or a 401 response. */
export async function requireUser(): Promise<SessionUser | Response> {
  return (await getSessionUser()) ?? errorResponse(401, "unauthenticated");
}

/** `user` if they're a member of `orgId`, else a 403 response. */
export async function requireMember(
  user: SessionUser,
  orgId: string,
): Promise<SessionUser | Response> {
  return (await isMember(user.id, orgId)) ? user : errorResponse(403, "forbidden");
}

export function parseQuery<S extends z.ZodType>(schema: S, url: string): z.infer<S> | Response {
  const params = Object.fromEntries(
    [...new URL(url).searchParams.entries()].filter(([, v]) => v !== ""),
  );
  const parsed = schema.safeParse(params);
  return parsed.success ? parsed.data : errorResponse(400, "invalid query", parsed.error.issues);
}
