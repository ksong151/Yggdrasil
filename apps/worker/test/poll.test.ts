import { describe, expect, it } from "vitest";
import { runWorker } from "../src/worker";
import { acmeOnFakeGitHub, MemoryQueue, MemoryStore } from "./helpers";

const MINUTE = 60_000;

/** Run the worker on a fake clock until `until` returns true (or the time budget runs out). */
async function runUntil(
  env: ReturnType<typeof acmeOnFakeGitHub>,
  opts: { store: MemoryStore; queue: MemoryQueue; until: () => boolean; budgetMs: number },
) {
  const controller = new AbortController();
  const stopAt = env.now() + opts.budgetMs;
  const logs: string[] = [];
  await runWorker({
    github: env.github,
    store: opts.store,
    queue: opts.queue,
    pollIntervalMs: 10 * MINUTE,
    idleMs: 5_000,
    signal: controller.signal,
    now: env.now,
    log: (m) => logs.push(m),
    sleep: async (ms) => {
      env.advance(ms);
      if (opts.until() || env.now() >= stopAt) controller.abort();
    },
  });
  return logs;
}

const owners = (store: MemoryStore, serviceId: string) =>
  store.rows
    .get("acme")
    ?.owners.filter((o) => o.serviceId === serviceId)
    .map((o) => o.handle);

describe("runWorker polling (no webhooks)", () => {
  it("syncs every installation at start, then picks up a change within one poll interval", async () => {
    const env = acmeOnFakeGitHub();
    const store = new MemoryStore();
    const queue = new MemoryQueue();
    await runUntil(env, { store, queue, until: () => store.writes === 1, budgetMs: MINUTE });
    expect(store.writes).toBe(1);

    const start = env.now();
    env.fake.setFile("shipping-service", ".github/CODEOWNERS", "* @acme/polled\n");
    await runUntil(env, {
      store,
      queue,
      until: () => owners(store, "acme.shipping-service")?.[0] === "@acme/polled",
      budgetMs: 11 * MINUTE,
    });
    expect(owners(store, "acme.shipping-service")).toEqual(["@acme/polled"]);
    expect(env.now() - start).toBeLessThanOrEqual(10 * MINUTE + 5_000);
    expect(queue.jobs.every((j) => j.reason === "poll" && j.status === "done")).toBe(true);
  });

  it("runs a queued job (e.g. from the API) before the next poll", async () => {
    const env = acmeOnFakeGitHub();
    const store = new MemoryStore();
    const queue = new MemoryQueue();
    await runUntil(env, { store, queue, until: () => store.writes === 1, budgetMs: MINUTE });
    env.fake.setFile("shipping-service", ".github/CODEOWNERS", "* @acme/api-triggered\n");
    await queue.enqueue("7", "api");
    const start = env.now();
    await runUntil(env, {
      store,
      queue,
      until: () => owners(store, "acme.shipping-service")?.[0] === "@acme/api-triggered",
      budgetMs: MINUTE,
    });
    expect(owners(store, "acme.shipping-service")).toEqual(["@acme/api-triggered"]);
    expect(env.now() - start).toBeLessThan(MINUTE);
  });

  it("records a failed job and keeps running", async () => {
    const env = acmeOnFakeGitHub();
    const store = new MemoryStore();
    const queue = new MemoryQueue();
    await queue.enqueue("999", "api"); // not an installation of this App
    const logs = await runUntil(env, {
      store,
      queue,
      until: () => store.writes === 1,
      budgetMs: MINUTE,
    });
    expect(queue.jobs[0]).toMatchObject({ installationId: "999", status: "failed" });
    expect(queue.jobs[0]!.error).toMatch(/404/);
    expect(logs.some((l) => l.startsWith("synced acme"))).toBe(true);
  });

  it("deduplicates queued jobs per installation", async () => {
    const queue = new MemoryQueue();
    const a = await queue.enqueue("7", "poll");
    const b = await queue.enqueue("7", "webhook:push");
    expect(b).toEqual({ id: a.id, created: false });
  });
});
