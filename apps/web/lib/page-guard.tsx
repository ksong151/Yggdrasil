import { notFound, redirect } from "next/navigation";
import { isMember, orgExists } from "@catalog/db";
import { getSessionUser, type SessionUser } from "./session";

/** For pages: redirect to sign-in without a session, 404 for unknown or foreign orgs. */
export async function requirePageMember(orgId: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (!(await orgExists(orgId)) || !(await isMember(user.id, orgId))) notFound();
  return user;
}
