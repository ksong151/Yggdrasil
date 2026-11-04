import { beforeEach, describe, expect, it, vi } from "vitest";
import { signedIn, signedOut } from "../test/api-mocks";

class Redirect extends Error {}
class NotFound extends Error {}
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirect(to);
  },
  notFound: () => {
    throw new NotFound();
  },
}));
vi.mock("@catalog/db", async () => (await import("../test/api-mocks")).db);
vi.mock("./session", async () => ({
  getSessionUser: async () => (await import("../test/api-mocks")).session.user,
}));

const { requirePageMember } = await import("./page-guard");

describe("requirePageMember", () => {
  beforeEach(signedIn);

  it("redirects to /signin without a session", async () => {
    signedOut();
    await expect(requirePageMember("acme")).rejects.toThrow(new Redirect("/signin"));
  });

  it("404s for an unknown org and for an org the user isn't in", async () => {
    await expect(requirePageMember("nope")).rejects.toBeInstanceOf(NotFound);
    await expect(requirePageMember("globex")).rejects.toBeInstanceOf(NotFound);
  });

  it("returns the user for a member", async () => {
    await expect(requirePageMember("acme")).resolves.toMatchObject({ id: "u1" });
  });
});
