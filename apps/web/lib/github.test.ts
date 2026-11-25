import { describe, expect, it, vi } from "vitest";
import { fetchGitHubOrgs, nextLink } from "./github";

const page = (orgs: [number, string][], next?: string) =>
  new Response(JSON.stringify(orgs.map(([id, login]) => ({ id, login }))), {
    headers: next ? { link: `<${next}>; rel="next", <https://api.github.com/x>; rel="last"` } : {},
  });

describe("fetchGitHubOrgs", () => {
  it("follows pagination, sends the user's token, and returns numeric ids", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(page([[9919, "Acme"]], "https://api.github.com/user/orgs?page=2"))
      .mockResolvedValueOnce(page([[1234, "globex"]]));
    expect(await fetchGitHubOrgs("gho_test", fetchMock)).toEqual([
      { id: "9919", login: "Acme" },
      { id: "1234", login: "globex" },
    ]);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "https://api.github.com/user/orgs?per_page=100",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer gho_test" }),
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("throws on an error response so callers keep existing memberships", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 401 }));
    await expect(fetchGitHubOrgs("bad", fetchMock)).rejects.toThrow(/returned 401/);
  });

  it("throws rather than return a cut-off list when there are too many pages", async () => {
    const fetchMock = vi.fn(async () =>
      page([[1, "a"]], "https://api.github.com/user/orgs?page=n"),
    );
    await expect(fetchGitHubOrgs("t", fetchMock)).rejects.toThrow(/more than 10 pages/);
    expect(fetchMock).toHaveBeenCalledTimes(10);
  });
});

describe("nextLink", () => {
  it("only follows next links on api.github.com", () => {
    expect(nextLink('<https://api.github.com/user/orgs?page=2>; rel="next"')).toBe(
      "https://api.github.com/user/orgs?page=2",
    );
    expect(nextLink('<https://evil.example.com/steal>; rel="next"')).toBeNull();
    expect(nextLink(null)).toBeNull();
  });
});
