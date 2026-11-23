// Minimal GitHub REST calls made with a signed-in user's OAuth token.

const API = "https://api.github.com";
const MAX_PAGES = 10; // 1,000 orgs is far beyond the target audience
const TIMEOUT_MS = 10_000;

export interface GitHubOrgRef {
  /** GitHub's numeric org id, as a string (stable; logins can be re-registered). */
  id: string;
  login: string;
}

/** Every org the user belongs to that this OAuth app may see (needs `read:org`). */
export async function fetchGitHubOrgs(
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GitHubOrgRef[]> {
  const orgs: GitHubOrgRef[] = [];
  let url: string | null = `${API}/user/orgs?per_page=100`;
  for (let page = 0; url; page++) {
    // A cut-off list would read as "left these orgs" and drop memberships, so fail instead.
    if (page === MAX_PAGES)
      throw new Error(`GitHub GET /user/orgs has more than ${MAX_PAGES} pages`);
    const res: Response = await fetchImpl(url, {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${accessToken}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "catalog",
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`GitHub GET /user/orgs returned ${res.status}`);
    const body = (await res.json()) as unknown;
    if (!Array.isArray(body)) throw new Error("GitHub GET /user/orgs returned a non-array body");
    for (const org of body) {
      const { id, login } = org as { id?: unknown; login?: unknown };
      if (typeof id === "number" && typeof login === "string") orgs.push({ id: String(id), login });
    }
    url = nextLink(res.headers.get("link"));
  }
  return orgs;
}

/** The rel="next" URL from a GitHub Link header, if any (and only on api.github.com). */
export function nextLink(link: string | null): string | null {
  const next = link?.split(",").find((part) => /rel="next"/.test(part));
  const url = next && /<([^>]+)>/.exec(next)?.[1];
  return url && url.startsWith(`${API}/`) ? url : null;
}
