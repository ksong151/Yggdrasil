// The long-running worker: runs queued sync jobs (from the API, webhooks, or
// polling) one at a time, and enqueues every installation once per poll
// interval, so it works with no inbound network access (spec 02, requirement 4).
import type { SyncQueue } from "@catalog/db";
import type { GitHubApp } from "@catalog/github";
import { syncInstallation, type SyncDeps, type SyncSummary } from "./sync";

export interface WorkerOptions extends SyncDeps {
  github: SyncDeps["github"] & Pick<GitHubApp, "listInstallations">;
  queue: SyncQueue;
  pollIntervalMs: number;
  /** How often to check the queue when idle. */
  idleMs?: number;
  signal?: AbortSignal;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  log?: (message: string) => void;
}

export function describeSync(s: SyncSummary): string {
  const failed = s.failed.length ? `, ${s.failed.length} failed` : "";
  return (
    `synced ${s.orgId}: ${s.repos} repos (${s.unchanged} unchanged${failed}), ` +
    `${s.services} services${s.wroteRows ? "" : ", no changes"}`
  );
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export async function runWorker(o: WorkerOptions): Promise<void> {
  const now = o.now ?? Date.now;
  const log = o.log ?? console.info;
  const idleMs = o.idleMs ?? 5_000;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let nextPoll = now();

  while (!o.signal?.aborted) {
    if (now() >= nextPoll) {
      nextPoll = now() + o.pollIntervalMs;
      try {
        for (const inst of await o.github.listInstallations())
          await o.queue.enqueue(inst.id, "poll");
      } catch (err) {
        log(`poll failed: ${message(err)}`);
      }
    }

    const job = await o.queue.claim();
    if (job) {
      try {
        const summary = await syncInstallation(o, job.installationId);
        log(`${describeSync(summary)} [${job.reason}]`);
        await o.queue.finish(job.id, null);
      } catch (err) {
        log(`sync of installation ${job.installationId} failed: ${message(err)}`);
        await o.queue.finish(job.id, message(err));
      }
      continue;
    }
    await sleep(Math.max(0, Math.min(idleMs, nextPoll - now())));
  }
}
