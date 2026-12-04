"use client";

import { useState } from "react";
import { SyncQueuedSchema } from "@catalog/shared";
import { formatUtc } from "../lib/format";

interface Props {
  orgId: string;
  /** ISO time of the last GitHub sync, or null for fixture/seeded data. */
  syncedAt: string | null;
  /** The org has a GitHub App installation, so it can be synced. */
  connected: boolean;
}

type State =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "done"; message: string }
  | { kind: "error"; message: string };

/** How fresh the catalog is, and a "Sync now" button for GitHub-connected orgs (spec 06). */
export function SyncStatus({ orgId, syncedAt, connected }: Props) {
  const [state, setState] = useState<State>({ kind: "idle" });

  async function syncNow() {
    setState({ kind: "busy" });
    try {
      const res = await fetch(`/api/orgs/${encodeURIComponent(orgId)}/sync`, { method: "POST" });
      const body: unknown = await res.json().catch(() => null);
      if (res.status === 202) {
        // The server answered, so an unexpected body still means "queued", not a network error.
        const queued = SyncQueuedSchema.safeParse(body);
        setState({
          kind: "done",
          message:
            queued.success && queued.data.alreadyQueued
              ? "A sync is already queued."
              : "Sync queued. Refresh in a minute to see changes.",
        });
        return;
      }
      const error = (body as { error?: unknown } | null)?.error;
      setState({
        kind: "error",
        message: typeof error === "string" ? error : `Sync failed (${res.status})`,
      });
    } catch {
      setState({ kind: "error", message: "Couldn't reach the server." });
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 text-sm text-slate-500">
      <span>
        {syncedAt
          ? `Last synced from GitHub ${formatUtc(syncedAt)}`
          : "Fixture data, not synced from GitHub"}
      </span>
      {connected && (
        <button
          type="button"
          onClick={syncNow}
          disabled={state.kind === "busy"}
          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {state.kind === "busy" ? "Queuing…" : "Sync now"}
        </button>
      )}
      {state.kind === "done" && (
        <span role="status" className="text-emerald-800">
          {state.message}
        </span>
      )}
      {state.kind === "error" && (
        <span role="alert" className="text-red-700">
          {state.message}
        </span>
      )}
    </div>
  );
}
