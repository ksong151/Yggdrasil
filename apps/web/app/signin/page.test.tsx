import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));
vi.mock("../../auth", () => ({ signIn: vi.fn(), signOut: vi.fn() }));
vi.mock("../../lib/session", () => ({ getSessionUser: async () => null }));

const { default: SignInPage } = await import("./page");

async function renderPage() {
  render(await SignInPage({ searchParams: Promise.resolve({}) }));
}

describe("sign-in page", () => {
  beforeEach(() => {
    vi.stubEnv("AUTH_DEV_MODE", "");
    vi.stubEnv("AUTH_GITHUB_ID", "");
    vi.stubEnv("AUTH_GITHUB_SECRET", "");
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
  });

  it("shows only GitHub sign-in once it's configured, even with AUTH_DEV_MODE=1", async () => {
    vi.stubEnv("AUTH_DEV_MODE", "1");
    vi.stubEnv("AUTH_GITHUB_ID", "Iv1.abc");
    vi.stubEnv("AUTH_GITHUB_SECRET", "s");
    await renderPage();
    expect(screen.getByRole("button", { name: "Sign in with GitHub" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sign in as Demo User" })).toBeNull();
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("offers the demo login, and says how to turn it off, without GitHub sign-in", async () => {
    vi.stubEnv("AUTH_DEV_MODE", "1");
    await renderPage();
    expect(screen.getByRole("button", { name: "Sign in as Demo User" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sign in with GitHub" })).toBeNull();
    const note = screen.getByRole("note").textContent ?? "";
    expect(note).toContain("GitHub sign-in isn't configured");
    expect(note).toContain("AUTH_GITHUB_ID");
    expect(note).not.toMatch(/coming soon|alpha/i);
  });

  it("says sign-in isn't configured when neither login is on", async () => {
    await renderPage();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/Sign-in isn.t configured/)).toBeTruthy();
  });
});
