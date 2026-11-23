import { configProblems } from "./lib/config";
import { devLoginEnabled } from "./lib/dev-mode";

/**
 * Runs once when the server starts. Refuses to boot with missing or invalid
 * configuration, or with the dev login enabled in production. Throwing alone
 * leaves `next start` running without serving, so exit explicitly.
 */
export function register(): void {
  try {
    const problems = configProblems(process.env);
    if (problems.length > 0) {
      throw new Error(`Invalid configuration:\n  - ${problems.join("\n  - ")}`);
    }
    devLoginEnabled();
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    if (process.env.NEXT_RUNTIME === "nodejs") process.exit(1);
    throw err;
  }
}
