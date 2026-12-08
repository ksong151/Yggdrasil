import { DEMO_USER } from "@catalog/db/demo";
import { githubLoginEnabled } from "./auth-env";

/** Demo account created by `pnpm seed`; the dev login signs in as this user. */
export const DEMO_EMAIL = DEMO_USER.email;

/**
 * Whether the dev-only credentials login is on: AUTH_DEV_MODE=1, NODE_ENV is
 * development or test, and GitHub sign-in isn't configured (once it is, only real
 * GitHub accounts sign in). Throws in production, where it would let anyone in.
 */
export function devLoginEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const requested = env.AUTH_DEV_MODE === "1";
  if (requested && env.NODE_ENV === "production") {
    throw new Error("AUTH_DEV_MODE=1 is not allowed when NODE_ENV=production. Unset it.");
  }
  if (githubLoginEnabled(env)) return false;
  return requested && (env.NODE_ENV === "development" || env.NODE_ENV === "test");
}
