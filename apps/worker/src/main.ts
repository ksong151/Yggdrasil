// `pnpm sync`: sync every installation of the GitHub App once, then exit.
// `pnpm worker`: run the queue + polling loop until Ctrl-C.
import {
  prisma,
  prismaSyncQueue,
  prismaSyncStore,
  requeueStaleSyncJobs,
  STALE_SYNC_JOB_MS,
} from "@catalog/db";
import { GitHubApp } from "@catalog/github";
import { loadConfig } from "./config";
import { syncInstallation } from "./sync";
import { describeSync, runWorker } from "./worker";

async function main(command: string | undefined): Promise<number> {
  if (command !== "sync" && command !== "worker") {
    console.error("usage: main.ts sync|worker");
    return 2;
  }
  const config = loadConfig(process.env);
  const github = new GitHubApp({
    appId: config.appId,
    privateKey: config.privateKey,
    baseUrl: config.baseUrl,
  });

  if (command === "sync") {
    const ids = config.installationId
      ? [config.installationId]
      : (await github.listInstallations()).map((i) => i.id);
    if (ids.length === 0) {
      console.error(
        "The GitHub App isn't installed on any org yet (GitHub: App settings → Install App).",
      );
      return 1;
    }
    let failures = 0;
    for (const id of ids) {
      // One broken installation (suspended, removed) doesn't stop the others.
      try {
        const summary = await syncInstallation({ github, store: prismaSyncStore }, id);
        console.info(describeSync(summary));
        for (const f of summary.failed) console.error(`  ${f.repo}: ${f.error}`);
        failures += summary.failed.length;
      } catch (err) {
        console.error(`installation ${id}: ${err instanceof Error ? err.message : String(err)}`);
        failures++;
      }
    }
    console.info("Done. Sign in with GitHub (as a member of the org) to see it in the catalog.");
    return failures ? 1 : 0;
  }

  const controller = new AbortController();
  for (const sig of ["SIGINT", "SIGTERM"] as const) process.once(sig, () => controller.abort());
  const requeued = await requeueStaleSyncJobs(STALE_SYNC_JOB_MS);
  if (requeued) console.info(`requeued ${requeued} stale job(s)`);
  console.info(`worker started; polling every ${config.pollIntervalMs / 60_000} min`);
  await runWorker({
    github,
    store: prismaSyncStore,
    queue: prismaSyncQueue,
    pollIntervalMs: config.pollIntervalMs,
    signal: controller.signal,
  });
  return 0;
}

main(process.argv[2])
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
