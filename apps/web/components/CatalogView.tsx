"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Facets, ServiceList, ServicesQuery } from "@catalog/shared";
import { CiBadge } from "./CiStatus";

interface Props {
  orgId: string;
  initial: ServiceList;
  initialQuery: ServicesQuery;
  facets: Facets;
}

function toSearch(q: ServicesQuery): string {
  const p = new URLSearchParams();
  if (q.q) p.set("q", q.q);
  if (q.owner) p.set("owner", q.owner);
  if (q.language) p.set("language", q.language);
  if (q.ci) p.set("ci", q.ci);
  if (q.page > 1) p.set("page", String(q.page));
  return p.toString();
}

export function CatalogView({ orgId, initial, initialQuery, facets }: Props) {
  const [query, setQuery] = useState<ServicesQuery>(initialQuery);
  const [data, setData] = useState<ServiceList>(initial);
  const [error, setError] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const loaded = useRef(toSearch(initialQuery));

  // "/" focuses the search box, unless you're already typing somewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(t?.tagName ?? "")) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Refetch as the query changes (debounced); the server rendered the first page.
  useEffect(() => {
    const search = toSearch(query);
    // The server rendered `initial`; only fetch when the query really changed.
    if (search === loaded.current) return;
    loaded.current = search;
    window.history.replaceState(null, "", search ? `?${search}` : window.location.pathname);
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/orgs/${orgId}/services?${search}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`Search failed (${res.status})`);
        setData((await res.json()) as ServiceList);
        setError(null);
      } catch (err) {
        if ((err as Error).name !== "AbortError") setError((err as Error).message);
      }
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [orgId, query]);

  const set = (patch: Partial<ServicesQuery>) => setQuery((q) => ({ ...q, page: 1, ...patch }));
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-72 flex-1">
          <input
            ref={searchRef}
            type="search"
            aria-label="Search services"
            value={query.q ?? ""}
            onChange={(e) => set({ q: e.target.value || undefined })}
            placeholder="Search services, descriptions, owners…"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 pr-10 shadow-sm focus:border-emerald-600 focus:outline-none"
          />
          <kbd className="absolute top-2 right-3 rounded border border-slate-200 px-1.5 text-xs text-slate-400">
            /
          </kbd>
        </div>
        <select
          aria-label="Filter by owner"
          value={query.owner ?? ""}
          onChange={(e) => set({ owner: e.target.value || undefined })}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All owners</option>
          {facets.owners.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
        <select
          aria-label="Filter by language"
          value={query.language ?? ""}
          onChange={(e) => set({ language: e.target.value || undefined })}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All languages</option>
          {facets.languages.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
        <select
          aria-label="Filter by CI status"
          value={query.ci ?? ""}
          onChange={(e) =>
            set({ ci: (e.target.value || undefined) as ServicesQuery["ci"] | undefined })
          }
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">Any CI status</option>
          <option value="failing">Failing</option>
          <option value="running">Running</option>
          <option value="passing">Passing</option>
          <option value="none">No CI status</option>
        </select>
      </div>

      {error && <p className="text-sm text-red-700">{error}</p>}
      <p className="text-sm text-slate-500" aria-live="polite">
        {data.total} {data.total === 1 ? "service" : "services"}
      </p>

      {data.items.length === 0 ? (
        <p className="rounded-md border border-dashed border-slate-300 p-8 text-center text-slate-500">
          No services match.
        </p>
      ) : (
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-md border border-slate-200 bg-white">
          {data.items.map((s) => (
            <li key={s.id} className="flex items-start gap-4 px-4 py-3 hover:bg-slate-50">
              <div className="min-w-0 flex-1">
                <Link
                  href={`/services/${s.id}`}
                  className="font-medium text-emerald-800 hover:underline"
                >
                  {s.name}
                </Link>
                {s.repo !== s.name && (
                  <span className="ml-2 text-xs text-slate-400">in {s.repo}</span>
                )}
                {s.ci && (
                  <span className="ml-2">
                    <CiBadge badge={s.ci} />
                  </span>
                )}
                {s.description && (
                  <p className="truncate text-sm text-slate-600">{s.description}</p>
                )}
              </div>
              <div className="w-64 shrink-0 text-sm text-slate-700">
                {s.owners.length > 0 ? (
                  s.owners.join(", ")
                ) : (
                  <span className="text-slate-400">No owner</span>
                )}
              </div>
              <div className="w-32 shrink-0 text-right text-sm text-slate-500">
                {s.language ?? "—"}
                {s.framework && <span className="block text-xs text-slate-400">{s.framework}</span>}
              </div>
            </li>
          ))}
        </ul>
      )}

      {(pages > 1 || query.page > 1) && (
        <div className="flex items-center justify-end gap-3 text-sm">
          <button
            disabled={query.page <= 1}
            onClick={() => setQuery((q) => ({ ...q, page: q.page - 1 }))}
            className="rounded border px-3 py-1 disabled:opacity-40"
          >
            Previous
          </button>
          <span>
            Page {query.page} of {pages}
          </span>
          <button
            disabled={query.page >= pages}
            onClick={() => setQuery((q) => ({ ...q, page: q.page + 1 }))}
            className="rounded border px-3 py-1 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
