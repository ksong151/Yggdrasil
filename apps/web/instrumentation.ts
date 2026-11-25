import { devLoginEnabled } from "./lib/dev-mode";

/**
 * Runs once when the server starts: refuse to boot with the dev login in production.
 * Throwing alone leaves `next start` running without serving, so exit explicitly.
 */
export function register(): void {
  try {
    devLoginEnabled();
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    if (process.env.NEXT_RUNTIME === "nodejs") process.exit(1);
    throw err;
  }
}
