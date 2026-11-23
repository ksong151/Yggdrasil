import { describe, expect, it, vi } from "vitest";
import { catalogUserForGitHub } from "./github-signin";

const profile = { id: 583231, login: "octo-example", name: "Octo", email: "octo@example.com" };
const deps = () => ({
  fetchOrgs: vi.fn(async () => [{ id: "9919", login: "Acme" }]),
  syncUser: vi.fn(async () => ({ userId: "cat_user_1" })),
  logError: vi.fn(),
});

describe("catalogUserForGitHub", () => {
  it("syncs by GitHub org ids and returns the Catalog user id (not GitHub's)", async () => {
    const d = deps();
    expect(await catalogUserForGitHub(profile, "gho_token", d)).toBe("cat_user_1");
    expect(d.fetchOrgs).toHaveBeenCalledWith("gho_token");
    expect(d.syncUser).toHaveBeenCalledWith(
      { githubId: "583231", login: "octo-example", name: "Octo" },
      ["9919"],
    );
  });

  it("never passes on the profile's email", async () => {
    const d = deps();
    await catalogUserForGitHub(profile, "gho_token", d);
    expect(JSON.stringify(d.syncUser.mock.calls)).not.toContain("octo@example.com");
  });

  it("keeps existing memberships (null orgs) when the org lookup fails", async () => {
    const d = deps();
    d.fetchOrgs.mockRejectedValueOnce(new Error("GitHub GET /user/orgs returned 502"));
    await catalogUserForGitHub(profile, "gho_token", d);
    expect(d.syncUser).toHaveBeenCalledWith(expect.anything(), null);
    expect(d.logError).toHaveBeenCalledWith(expect.stringContaining("502"));
  });

  it("keeps existing memberships when there is no access token", async () => {
    const d = deps();
    await catalogUserForGitHub(profile, undefined, d);
    expect(d.fetchOrgs).not.toHaveBeenCalled();
    expect(d.syncUser).toHaveBeenCalledWith(expect.anything(), null);
  });

  it("never passes the access token anywhere but the org lookup", async () => {
    const d = deps();
    d.fetchOrgs.mockRejectedValueOnce(new Error("boom"));
    await catalogUserForGitHub(profile, "gho_secret_token", d);
    expect(JSON.stringify(d.syncUser.mock.calls)).not.toContain("gho_secret_token");
    expect(JSON.stringify(d.logError.mock.calls)).not.toContain("gho_secret_token");
  });

  it("rejects a profile without a numeric id or a login", async () => {
    await expect(catalogUserForGitHub({ id: null, login: "x" }, "t", deps())).rejects.toThrow(
      /numeric id/,
    );
    await expect(catalogUserForGitHub({ id: 1 }, "t", deps())).rejects.toThrow(/login/);
  });
});
