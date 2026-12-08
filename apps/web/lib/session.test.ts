import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = { session: null as { user: { id: string; email: string; name: string } } | null };
vi.mock("../auth", () => ({ auth: async () => state.session }));
// "demo" is the seeded demo user; "gh" is a GitHub user (no email stored).
const USERS: Record<string, { email: string | null }> = {
  demo: { email: "demo@example.com" },
  gh: { email: null },
};
vi.mock("@catalog/db", () => ({ findUser: async (id: string) => USERS[id] ?? null }));

const { getSessionUser } = await import("./session");

const demoSession = { user: { id: "demo", email: "demo@example.com", name: "Demo User" } };
const devLoginOn = () => vi.stubEnv("AUTH_DEV_MODE", "1");
const githubConfigured = () => {
  vi.stubEnv("AUTH_GITHUB_ID", "Iv1.abc");
  vi.stubEnv("AUTH_GITHUB_SECRET", "s");
};

describe("getSessionUser", () => {
  beforeEach(() => {
    state.session = null;
    vi.stubEnv("AUTH_DEV_MODE", "");
    vi.stubEnv("AUTH_GITHUB_ID", "");
    vi.stubEnv("AUTH_GITHUB_SECRET", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns null without a session", async () => {
    expect(await getSessionUser()).toBeNull();
  });

  it("returns the user for a valid GitHub session", async () => {
    githubConfigured();
    state.session = { user: { id: "gh", email: "octo@example.org", name: "Octo" } };
    expect(await getSessionUser()).toEqual({ id: "gh", email: "octo@example.org", name: "Octo" });
  });

  it("returns the demo user while the dev login is on", async () => {
    devLoginOn();
    state.session = demoSession;
    expect(await getSessionUser()).toEqual({
      id: "demo",
      email: "demo@example.com",
      name: "Demo User",
    });
  });

  it("signs the demo user out once GitHub sign-in is configured", async () => {
    devLoginOn();
    githubConfigured();
    state.session = demoSession;
    expect(await getSessionUser()).toBeNull();
  });

  it("signs the demo user out when the dev login is off", async () => {
    state.session = demoSession;
    expect(await getSessionUser()).toBeNull();
  });

  it("treats a session whose user was deleted (database reset) as signed out", async () => {
    devLoginOn();
    state.session = { user: { id: "gone", email: "demo@example.com", name: "Demo User" } };
    expect(await getSessionUser()).toBeNull();
  });
});
