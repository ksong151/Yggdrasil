import Link from "next/link";
import type { ServiceDetail } from "@catalog/shared";
import { formatUtc } from "../lib/format";
import { CiStatePill } from "./CiStatus";
import { SourceRef } from "./SourceRef";

const OWNER_TYPE: Record<string, string> = {
  team: "Team",
  user: "Person",
  email: "Email",
  name: "Person",
};

function Section({
  title,
  id,
  children,
}: {
  title: string;
  /** Labels the section as a landmark (heading id). */
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="rounded-lg border border-slate-200 bg-white p-5">
      <h2 id={id} className="mb-3 text-sm font-semibold tracking-wide text-slate-500 uppercase">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function ServiceDetailView({ service }: { service: ServiceDetail }) {
  const internal = service.dependencies.filter((d) => d.internal && d.service);
  const external = service.dependencies.filter((d) => !d.internal);
  const runtime = external.filter((d) => d.scope === "runtime");
  const dev = external.filter((d) => d.scope !== "runtime");

  return (
    <div className="space-y-6">
      <div>
        <nav className="mb-2 text-sm text-slate-500">
          <Link href={`/orgs/${service.orgId}`} className="hover:underline">
            Services
          </Link>{" "}
          / {service.name}
        </nav>
        <h1 className="text-3xl font-semibold">{service.name}</h1>
        {service.description && (
          <p className="mt-1 text-lg text-slate-600">{service.description}</p>
        )}
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
            repo: {service.repo}
            {service.root && ` / ${service.root}`}
          </span>
          {service.language && (
            <span className="rounded bg-sky-50 px-2 py-0.5 text-sky-800">{service.language}</span>
          )}
          {service.framework && (
            <span className="rounded bg-violet-50 px-2 py-0.5 text-violet-800">
              {service.framework}
            </span>
          )}
        </div>
      </div>

      <section
        aria-labelledby="contact"
        className="rounded-lg border border-emerald-200 bg-emerald-50 p-5"
      >
        <h2 id="contact" className="mb-3 text-lg font-semibold text-emerald-900">
          Who to contact
        </h2>
        {service.owners.length === 0 ? (
          <p className="text-emerald-900">
            No owner found. Add a CODEOWNERS file to {service.repo} to claim this service.
          </p>
        ) : (
          <ul className="space-y-2">
            {service.owners.map((o) => (
              <li key={o.handle} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-lg font-medium text-emerald-950">{o.handle}</span>
                <span className="rounded bg-white/70 px-1.5 text-xs text-emerald-800">
                  {OWNER_TYPE[o.type] ?? o.type}
                </span>
                {o.confidence === "low" && (
                  <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-800">
                    low confidence: from manifest author, no CODEOWNERS rule
                  </span>
                )}
                <SourceRef source={o.source} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <Section title={`Depends on (${internal.length})`}>
          {internal.length === 0 ? (
            <p className="text-sm text-slate-500">No internal dependencies.</p>
          ) : (
            <ul className="space-y-1.5">
              {internal.map((d) => (
                <li
                  key={`${d.ecosystem}-${d.name}-${d.scope}`}
                  className="flex flex-wrap items-baseline gap-x-2"
                >
                  <Link
                    href={`/services/${d.service!.id}`}
                    className="font-medium text-emerald-800 hover:underline"
                  >
                    {d.service!.name}
                  </Link>
                  <span className="text-xs text-slate-500">
                    {d.name}
                    {d.version && ` ${d.version}`}
                  </span>
                  <SourceRef source={d.source} />
                </li>
              ))}
            </ul>
          )}
          {external.length > 0 && (
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer text-slate-600">
                {runtime.length} external runtime, {dev.length} dev dependencies
              </summary>
              {[...new Set(external.map((d) => d.source.path))].map((path) => {
                const deps = external.filter((d) => d.source.path === path);
                return (
                  <div key={path} className="mt-2">
                    <SourceRef source={deps[0]!.source} />
                    <ul className="mt-1 columns-2 gap-4 text-slate-600">
                      {deps.map((d) => (
                        <li key={`${d.ecosystem}-${d.name}-${d.scope}`} className="truncate">
                          {d.name}{" "}
                          <span className="text-xs text-slate-400">
                            {d.version ?? ""}
                            {d.scope === "dev" && " (dev)"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </details>
          )}
        </Section>

        <Section title={`Used by (${service.dependents.length})`} id="used-by">
          {service.dependents.length === 0 ? (
            <p className="text-sm text-slate-500">No other service depends on this one.</p>
          ) : (
            <ul className="space-y-1.5">
              {service.dependents.map((d) => (
                <li key={d.id} className="flex flex-wrap items-baseline gap-x-2">
                  <Link
                    href={`/services/${d.id}`}
                    className="font-medium text-emerald-800 hover:underline"
                  >
                    {d.name}
                  </Link>
                  <SourceRef source={d.source} />
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section title={`Blast radius (${service.blastRadius.length})`} id="blast-radius">
        {service.blastRadius.length === 0 ? (
          <p className="text-sm text-slate-500">
            No other service depends on this one, directly or indirectly.
          </p>
        ) : (
          <>
            <p className="mb-3 text-sm text-slate-600">
              If {service.name} breaks, these services depend on it, directly or through other
              services.{" "}
              <Link
                href={`/orgs/${service.orgId}/graph?focus=${encodeURIComponent(service.id)}&depth=${Math.min(
                  5,
                  Math.max(...service.blastRadius.map((b) => b.depth)),
                )}`}
                className="text-emerald-800 hover:underline"
              >
                Show in dependency graph
              </Link>
            </p>
            <ul className="columns-1 gap-6 space-y-1.5 sm:columns-2">
              {service.blastRadius.map((b) => (
                <li key={b.id} className="flex flex-wrap items-baseline gap-x-2">
                  <Link
                    href={`/services/${b.id}`}
                    className="font-medium text-emerald-800 hover:underline"
                  >
                    {b.name}
                  </Link>
                  <span className="text-xs text-slate-500">
                    {b.via ? `${b.depth} hops via ${b.via.name}` : "direct"}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>

      <Section title={`CI (${service.ci.length})`} id="ci">
        {service.ci.length === 0 ? (
          <p className="text-sm text-slate-500">
            No GitHub Actions workflows run for this service.
          </p>
        ) : (
          <ul className="space-y-3">
            {service.ci.map((w) => (
              <li key={w.path}>
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="font-medium">{w.name}</span>
                  {w.run ? (
                    <>
                      <CiStatePill state={w.run.state} conclusion={w.run.conclusion} />
                      {w.run.url ? (
                        <a
                          href={w.run.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm text-emerald-800 hover:underline"
                        >
                          Run #{w.run.runNumber}
                        </a>
                      ) : (
                        <span className="text-sm text-slate-600">Run #{w.run.runNumber}</span>
                      )}
                      <span className="text-xs text-slate-500">
                        <span className="font-mono">{w.run.headSha.slice(0, 7)}</span> ·{" "}
                        {formatUtc(w.run.updatedAt)}
                      </span>
                    </>
                  ) : (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">
                      No runs synced
                    </span>
                  )}
                  <SourceRef source={w.source} />
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  on {w.triggers.join(", ") || "—"} · jobs: {w.jobs.join(", ") || "—"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={`Docs (${service.docs.length})`}>
        {service.docs.length === 0 ? (
          <p className="text-sm text-slate-500">No Markdown docs found.</p>
        ) : (
          <ul className="space-y-4">
            {service.docs.map((d) => (
              <li key={d.path}>
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-medium">{d.title}</span>
                  <SourceRef source={d.source} />
                </div>
                {d.excerpt && <p className="mt-0.5 text-sm text-slate-600">{d.excerpt}</p>}
              </li>
            ))}
          </ul>
        )}
      </Section>

      {service.warnings.length > 0 && (
        <section
          aria-labelledby="warnings"
          className="rounded-lg border border-amber-300 bg-amber-50 p-5"
        >
          <h2 id="warnings" className="mb-1 text-sm font-semibold text-amber-900">
            Files Catalog couldn&apos;t read ({service.warnings.length})
          </h2>
          <p className="mb-3 text-sm text-amber-800">
            Facts from these files are missing above. Fix the file and re-sync.
          </p>
          <ul className="space-y-1.5">
            {service.warnings.map((w) => (
              <li
                key={`${w.source.path}:${w.source.line ?? ""}:${w.message}`}
                className="flex flex-wrap items-baseline gap-x-2 text-sm text-amber-950"
              >
                <span>{w.message}</span>
                <SourceRef source={w.source} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <Section title="Sources">
        <p className="mb-2 text-sm text-slate-500">
          The owners, dependencies, docs and workflows on this page come from these files.
        </p>
        <ul className="space-y-0.5">
          {service.sources.map((s) => (
            <li key={s.path}>
              <SourceRef source={s} />
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
