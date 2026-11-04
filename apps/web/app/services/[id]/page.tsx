import { notFound, redirect } from "next/navigation";
import { getService, isMember } from "@catalog/db";
import { AppHeader } from "../../../components/AppHeader";
import { ServiceDetailView } from "../../../components/ServiceDetailView";
import { getSessionUser } from "../../../lib/session";

export const dynamic = "force-dynamic";

/** Next.js already decodes params; decode leftovers defensively and treat garbage as not found. */
function safeDecode(id: string): string {
  try {
    return decodeURIComponent(id);
  } catch {
    return id;
  }
}

export default async function ServicePage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  const service = id.length <= 200 ? await getService(safeDecode(id)) : null;
  if (!service || !(await isMember(user.id, service.orgId))) notFound();

  return (
    <>
      <AppHeader orgId={service.orgId} userName={user.name} />
      <main className="mx-auto max-w-6xl px-6 py-8">
        <ServiceDetailView service={service} />
      </main>
    </>
  );
}
