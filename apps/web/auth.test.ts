import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Capture what auth.ts hands to Auth.js; providers are chosen when the module loads.
const nextAuth = vi.fn((_config: { providers: { id: string }[] }) => ({
  handlers: {},
  auth: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("next-auth", () => ({ default: nextAuth }));
vi.mock("next-auth/providers/credentials", () => ({
  default: (options: { id: string }) => ({ id: options.id }),
}));
vi.mock("next-auth/providers/github", () => ({ default: () => ({ id: "github" }) }));
vi.mock("@catalog/db", () => ({ prisma: {}, syncGitHubUser: vi.fn() }));

async function providerIds(): Promise<string[]> {
  vi.resetModules();
  nextAuth.mockClear();
  await import("./auth");
  return nextAuth.mock.calls[0]?.[0].providers.map((p) => p.id) ?? [];
}

describe("auth providers", () => {
  beforeEach(() => {
    vi.stubEnv("AUTH_DEV_MODE", "1");
    vi.stubEnv("AUTH_GITHUB_ID", "");
    vi.stubEnv("AUTH_GITHUB_SECRET", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("registers only GitHub once it's configured, even with AUTH_DEV_MODE=1", async () => {
    vi.stubEnv("AUTH_GITHUB_ID", "Iv1.abc");
    vi.stubEnv("AUTH_GITHUB_SECRET", "s");
    expect(await providerIds()).toEqual(["github"]);
  });

  it("registers only the dev login without GitHub sign-in", async () => {
    expect(await providerIds()).toEqual(["dev"]);
  });

  it("registers neither without GitHub sign-in or AUTH_DEV_MODE", async () => {
    vi.stubEnv("AUTH_DEV_MODE", "");
    expect(await providerIds()).toEqual([]);
  });
});
