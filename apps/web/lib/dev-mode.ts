import { DEMO_USER } from "@catalog/db/demo";

/** Demo account created by `pnpm seed`; the dev login signs in as this user. */
export const DEMO_EMAIL = DEMO_USER.email;

/**
 * Whether the dev-only credentials login is on. Refuses to run with
 * AUTH_DEV_MODE=1 in production: there it would let anyone sign in.
 */
export function devLoginEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const on = env.AUTH_DEV_MODE === "1";
  if (on && env.NODE_ENV === "production") {
    throw new Error("AUTH_DEV_MODE=1 is not allowed when NODE_ENV=production. Unset it.");
  }
  return on;
}
