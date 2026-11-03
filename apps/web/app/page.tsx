import { redirect } from "next/navigation";
import { firstOrgFor } from "@catalog/db";
import { getSessionUser } from "../lib/session";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  const orgId = await firstOrgFor(user.id);
  if (!orgId) redirect("/signin?error=no-org");
  redirect(`/orgs/${orgId}`);
}
