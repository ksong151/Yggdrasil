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

  it("is simply off in production without AUTH_DEV_MODE", () => {
    expect(devLoginEnabled({ NODE_ENV: "production" })).toBe(false);
  });
});
