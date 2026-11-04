import { getGraph } from "@catalog/db";
import { focusGraph, GraphQuerySchema } from "@catalog/shared";
import { AppHeader } from "../../../../components/AppHeader";
import { GraphView } from "../../../../components/GraphView";
import { requirePageMember } from "../../../../lib/page-guard";

export const dynamic = "force-dynamic";

export default async function GraphPage(props: {
  params: Promise<{ orgId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orgId } = await props.params;
  const user = await requirePageMember(orgId);
  const sp = await props.searchParams;
  const parsed = GraphQuerySchema.safeParse({
    focus: typeof sp.focus === "string" && sp.focus ? sp.focus : undefined,
    depth: typeof sp.depth === "string" && sp.depth ? sp.depth : undefined,
  });
  const query = parsed.success ? parsed.data : { depth: 1 };
  const full = await getGraph(orgId);
  const focus = query.focus && full.nodes.some((n) => n.id === query.focus) ? query.focus : null;
  const initial = focus ? focusGraph(full, focus, query.depth) : full;

  return (
    <>
      <AppHeader orgId={orgId} userName={user.name} />
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        <div>
          <h1 className="text-2xl font-semibold">Dependency graph</h1>
          <p className="text-slate-600">
            Internal dependencies between services, resolved from package.json, pyproject.toml and
            go.mod. Arrows point from a service to what it depends on.
          </p>
        </div>
        <GraphView
          orgId={orgId}
          initial={initial}
          initialFocus={focus}
          initialDepth={query.depth}
        />
      </main>
    </>
  );
}
