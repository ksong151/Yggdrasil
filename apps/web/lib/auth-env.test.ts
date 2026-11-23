import { describe, expect, it } from "vitest";
import { githubLoginEnabled } from "./auth-env";

describe("githubLoginEnabled", () => {
  it("needs both the client id and the secret", () => {
    expect(githubLoginEnabled({ AUTH_GITHUB_ID: "Iv1.x", AUTH_GITHUB_SECRET: "s" })).toBe(true);
    expect(githubLoginEnabled({ AUTH_GITHUB_ID: "Iv1.x" })).toBe(false);
    expect(githubLoginEnabled({ AUTH_GITHUB_ID: " ", AUTH_GITHUB_SECRET: "s" })).toBe(false);
    expect(githubLoginEnabled({})).toBe(false);
  });
});
