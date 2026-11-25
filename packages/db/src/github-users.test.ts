import { beforeEach, describe, expect, it, vi } from "vitest";

// A fake transaction so syncGitHubUser's queries can be asserted without Postgres.
const tx = {
  user: { upsert: vi.fn() },
  membership: { findMany: vi.fn(), deleteMany: vi.fn(), createMany: vi.fn() },
  org: { findMany: vi.fn() },
};
vi.mock("./client", () => ({
  prisma: { $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) },
}));

const { planMemberships, syncGitHubUser } = await import("./github-users");

const identity = { githubId: "583231", login: "octo", name: "Octo" };

beforeEach(() => {
  vi.clearAllMocks();
  tx.user.upsert.mockResolvedValue({ id: "u1" });
  tx.membership.findMany.mockResolvedValue([{ orgId: "acme" }, { orgId: "old-org" }]);
  tx.org.findMany.mockResolvedValue([{ id: "acme" }, { id: "globex" }]);
});

describe("syncGitHubUser", () => {
  it("matches the user by GitHub id only and never stores an email", async () => {
    await syncGitHubUser(identity, []);
    expect(tx.user.upsert).toHaveBeenCalledWith({
      where: { githubId: "583231" },
      create: { githubId: "583231", githubLogin: "octo", name: "Octo" },
      update: { githubLogin: "octo", name: "Octo" },
    });
    expect(JSON.stringify(tx.user.upsert.mock.calls)).not.toContain("email");
  });

  it("matches orgs by GitHub's numeric org id, not by login", async () => {
    await syncGitHubUser(identity, ["9919", "1234"]);
    expect(tx.org.findMany).toHaveBeenCalledWith({
      where: { githubOrgId: { in: ["9919", "1234"] } },
      select: { id: true },
    });
  });

  it("adds new memberships and removes ones for orgs the user left", async () => {
    const result = await syncGitHubUser(identity, ["9919", "1234"]);
    expect(tx.membership.deleteMany).toHaveBeenCalledWith({
      where: { userId: "u1", orgId: { in: ["old-org"] } },
    });
    expect(tx.membership.createMany).toHaveBeenCalledWith({
      data: [{ userId: "u1", orgId: "globex" }],
      skipDuplicates: true,
    });
    expect(result).toEqual({ userId: "u1", orgIds: ["acme", "globex"] });
  });

  it("keeps existing memberships when GitHub's org list was unavailable", async () => {
    const result = await syncGitHubUser(identity, null);
    expect(tx.org.findMany).not.toHaveBeenCalled();
    expect(tx.membership.deleteMany).not.toHaveBeenCalled();
    expect(tx.membership.createMany).not.toHaveBeenCalled();
    expect(result.orgIds).toEqual(["acme", "old-org"]);
  });

  it("removes every membership when the user is in no connected org", async () => {
    tx.org.findMany.mockResolvedValue([]);
    await syncGitHubUser(identity, []);
    expect(tx.org.findMany).not.toHaveBeenCalled();
    expect(tx.membership.deleteMany).toHaveBeenCalledWith({
      where: { userId: "u1", orgId: { in: ["acme", "old-org"] } },
    });
  });
});

describe("planMemberships", () => {
  it("changes nothing when already in sync", () => {
    expect(planMemberships(["acme"], ["acme"])).toEqual({ add: [], remove: [] });
  });
});
