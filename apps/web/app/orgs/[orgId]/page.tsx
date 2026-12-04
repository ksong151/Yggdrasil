import { listFacets, listServices, orgSyncStatus } from "@catalog/db";
import { ServicesQuerySchema } from "@catalog/shared";
import { AppHeader } from "../../../components/AppHeader";
import { CatalogView } from "../../../components/CatalogView";
import { SyncStatus } from "../../../components/SyncStatus";
import { requirePageMember } from "../../../lib/page-guard";

export const dynamic = "force-dynamic";

export default async function CatalogPage(props: {
  params: Promise<{ orgId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orgId } = await props.params;
  const user = await requirePageMember(orgId);
  const raw = Object.fromEntries(
    Object.entries(await props.searchParams).filter(
      (e): e is [string, string] => typeof e[1] === "string" && e[1] !== "",
    ),
  );
  const parsed = ServicesQuerySchema.safeParse(raw);
  const query = parsed.success ? parsed.data : { page: 1 };
  const [initial, facets, sync] = await Promise.all([
    listServices(orgId, query),
    listFacets(orgId),
    orgSyncStatus(orgId),
  ]);

  return (
    <>
      <AppHeader orgId={orgId} userName={user.name} />
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        <div>
          <h1 className="text-2xl font-semibold">Services</h1>
          <p className="text-slate-600">
            Built from CODEOWNERS, manifests, READMEs and CI workflows in every repo. Click a
            service for owners, dependencies, docs and CI status.
          </p>
          <div className="mt-2">
            <SyncStatus
              orgId={orgId}
              syncedAt={sync.syncedAt?.toISOString() ?? null}
              connected={sync.connected}
            />
          </div>
        </div>
        <CatalogView orgId={orgId} initial={initial} initialQuery={query} facets={facets} />
      </main>
    </>
  );
}
