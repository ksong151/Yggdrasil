import { devLoginEnabled } from "./lib/dev-mode";

/** Runs once when the server starts: refuse to boot with the dev login in production. */
export function register(): void {
  devLoginEnabled();
}
