import { describe, expect, it } from "vitest";
import { devLoginEnabled } from "./dev-mode";

describe("devLoginEnabled", () => {
  it("is on only when AUTH_DEV_MODE=1", () => {
    expect(devLoginEnabled({ AUTH_DEV_MODE: "1", NODE_ENV: "development" })).toBe(true);
    expect(devLoginEnabled({ AUTH_DEV_MODE: "1", NODE_ENV: "test" })).toBe(true);
    expect(devLoginEnabled({ AUTH_DEV_MODE: "0", NODE_ENV: "development" })).toBe(false);
    expect(devLoginEnabled({ NODE_ENV: "development" })).toBe(false);
  });

  it("throws when the dev login is enabled in production", () => {
    expect(() => devLoginEnabled({ AUTH_DEV_MODE: "1", NODE_ENV: "production" })).toThrow(
      /AUTH_DEV_MODE=1 is not allowed when NODE_ENV=production/,
    );
  });

  it("stays off for any other NODE_ENV, including unset", () => {
    expect(devLoginEnabled({ AUTH_DEV_MODE: "1" })).toBe(false);
    expect(devLoginEnabled({ AUTH_DEV_MODE: "1", NODE_ENV: "staging" })).toBe(false);
  });

  it("is off once GitHub sign-in is configured, so only GitHub accounts sign in", () => {
    const github = { AUTH_GITHUB_ID: "Iv1.abc", AUTH_GITHUB_SECRET: "s" };
    expect(devLoginEnabled({ AUTH_DEV_MODE: "1", NODE_ENV: "development", ...github })).toBe(false);
    expect(devLoginEnabled({ AUTH_DEV_MODE: "1", NODE_ENV: "test", ...github })).toBe(false);
    // Half-configured GitHub sign-in doesn't count: the dev login stays on.
    expect(
      devLoginEnabled({ AUTH_DEV_MODE: "1", NODE_ENV: "development", AUTH_GITHUB_ID: "Iv1.abc" }),
    ).toBe(true);
  });

  it("still refuses AUTH_DEV_MODE=1 in production when GitHub sign-in is configured", () => {
    expect(() =>
      devLoginEnabled({
        AUTH_DEV_MODE: "1",
        NODE_ENV: "production",
        AUTH_GITHUB_ID: "Iv1.abc",
        AUTH_GITHUB_SECRET: "s",
      }),
    ).toThrow(/not allowed when NODE_ENV=production/);
  });

  it("is simply off in production without AUTH_DEV_MODE", () => {
    expect(devLoginEnabled({ NODE_ENV: "production" })).toBe(false);
  });
});
