import { findUser } from "@catalog/db";
import { auth } from "../auth";
import { DEMO_EMAIL, devLoginEnabled } from "./dev-mode";

export interface SessionUser {
  id: string;
  email: string | null;
  name: string | null;
}

/**
 * The signed-in user, or null. A valid session whose user no longer exists
 * (e.g. the database was reset) counts as signed out, and so does a demo-user
 * session once the dev login is off (e.g. GitHub sign-in was configured since).
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await auth();
  const id = session?.user?.id;
  const user = id ? await findUser(id) : null;
  if (!id || !user) return null;
  // Only the dev login signs in as the demo user; GitHub users have no stored email.
  if (user.email === DEMO_EMAIL && !devLoginEnabled()) return null;
  return { id, email: session.user?.email ?? null, name: session.user?.name ?? null };
}
