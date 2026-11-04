import { DEMO_USER } from "@catalog/db/demo";

/** Demo account created by `pnpm seed`; the dev login signs in as this user. */
export const DEMO_EMAIL = DEMO_USER.email;

/**
 * Whether the dev-only credentials login is on: AUTH_DEV_MODE=1 and NODE_ENV
 * is development or test. Throws in production, where it would let anyone in.
 */
export function devLoginEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const requested = env.AUTH_DEV_MODE === "1";
  if (requested && env.NODE_ENV === "production") {
    throw new Error("AUTH_DEV_MODE=1 is not allowed when NODE_ENV=production. Unset it.");
  }
  return requested && (env.NODE_ENV === "development" || env.NODE_ENV === "test");
}
