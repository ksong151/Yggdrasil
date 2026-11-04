import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { session: null as { user: { id: string; email: string; name: string } } | null };
vi.mock("../auth", () => ({ auth: async () => state.session }));
vi.mock("@catalog/db", () => ({ userExists: async (id: string) => id === "u1" }));

const { getSessionUser } = await import("./session");

describe("getSessionUser", () => {
  beforeEach(() => {
    state.session = null;
  });

  it("returns null without a session", async () => {
    expect(await getSessionUser()).toBeNull();
  });

  it("returns the user for a valid session", async () => {
    state.session = { user: { id: "u1", email: "demo@example.com", name: "Demo User" } };
    expect(await getSessionUser()).toEqual({
      id: "u1",
      email: "demo@example.com",
      name: "Demo User",
    });
  });

  it("treats a session whose user was deleted (database reset) as signed out", async () => {
    state.session = { user: { id: "gone", email: "demo@example.com", name: "Demo User" } };
    expect(await getSessionUser()).toBeNull();
  });
});
