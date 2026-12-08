// Worker configuration from the environment. The private key is read from a
// file path (never an env value), and nothing secret is ever printed.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { z } from "zod";

const EnvSchema = z.object({
  DATABASE_URL: z
    .string({ error: "is required" })
    .regex(/^postgres(ql)?:\/\//, "must be a postgresql:// URL"),
  GITHUB_APP_ID: z
    .string({ error: "is required (the App ID on the GitHub App's settings page)" })
    .regex(/^\d+$/, "must be the App's numeric ID"),
  GITHUB_APP_PRIVATE_KEY_PATH: z
    .string({ error: "is required (path to the App's downloaded .pem private key)" })
    .min(1, "must point at the App's .pem file"),
  GITHUB_INSTALLATION_ID: z
    .string()
    .regex(/^\d+$/, "must be numeric")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  SYNC_INTERVAL_MINUTES: z.coerce.number().positive().default(10),
  GITHUB_API_URL: z.url().optional(),
});

export interface WorkerConfig {
  appId: string;
  privateKey: string;
  installationId: string | undefined;
  pollIntervalMs: number;
  baseUrl: string | undefined;
}

/** `~/x` and paths relative to where the command was run (pnpm sets INIT_CWD). */
export function resolveKeyPath(p: string, env: NodeJS.ProcessEnv): string {
  if (p === "~" || p.startsWith("~/")) return path.join(homedir(), p.slice(1));
  return path.resolve(env.INIT_CWD ?? process.cwd(), p);
}

export function loadConfig(env: NodeJS.ProcessEnv): WorkerConfig {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`);
    throw new Error(
      `Missing or invalid settings (in .env, or the environment):\n${problems.join("\n")}`,
    );
  }
  const keyPath = resolveKeyPath(parsed.data.GITHUB_APP_PRIVATE_KEY_PATH, env);
  let privateKey: string;
  try {
    privateKey = readFileSync(keyPath, "utf8");
  } catch {
    throw new Error(`Can't read GITHUB_APP_PRIVATE_KEY_PATH (${keyPath})`);
  }
  if (!privateKey.includes("PRIVATE KEY-----"))
    throw new Error(`GITHUB_APP_PRIVATE_KEY_PATH (${keyPath}) isn't a PEM private key`);
  return {
    appId: parsed.data.GITHUB_APP_ID,
    privateKey,
    installationId: parsed.data.GITHUB_INSTALLATION_ID,
    pollIntervalMs: parsed.data.SYNC_INTERVAL_MINUTES * 60_000,
    baseUrl: parsed.data.GITHUB_API_URL,
  };
}
