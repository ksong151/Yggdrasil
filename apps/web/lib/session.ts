import { userExists } from "@catalog/db";
import { auth } from "../auth";

export interface SessionUser {
  id: string;
  email: string | null;
  name: string | null;
}

/**
 * The signed-in user, or null. A valid session whose user no longer exists
 * (e.g. the database was reset) counts as signed out.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await auth();
  const id = session?.user?.id;
  if (!id || !(await userExists(id))) return null;
  return { id, email: session.user?.email ?? null, name: session.user?.name ?? null };
}
