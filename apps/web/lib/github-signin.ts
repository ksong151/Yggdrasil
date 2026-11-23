import type { GitHubIdentity } from "@catalog/db";
import type { GitHubOrgRef } from "./github";

export interface GitHubSignInDeps {
  fetchOrgs: (accessToken: string) => Promise<GitHubOrgRef[]>;
  syncUser: (
    identity: GitHubIdentity,
    githubOrgIds: string[] | null,
  ) => Promise<{ userId: string }>;
  logError: (message: string) => void;
}

/**
 * On a GitHub sign-in: look up the user's orgs with their OAuth token, sync the
 * Catalog user and memberships, and return the Catalog user id for the session.
 * The GitHub token is used once and never returned or stored.
 */
export async function catalogUserForGitHub(
  profile: Record<string, unknown>,
  accessToken: string | undefined,
  deps: GitHubSignInDeps,
): Promise<string> {
  if (typeof profile.id !== "number" || typeof profile.login !== "string") {
    throw new Error("GitHub profile is missing a numeric id or a login");
  }
  let githubOrgIds: string[] | null = null;
  if (accessToken) {
    try {
      githubOrgIds = (await deps.fetchOrgs(accessToken)).map((o) => o.id);
    } catch (err) {
      // Keep existing memberships rather than drop them on a GitHub hiccup.
      deps.logError(`GitHub org lookup failed: ${(err as Error).message}`);
    }
  }
  const { userId } = await deps.syncUser(
    {
      githubId: String(profile.id),
      login: profile.login,
      name: typeof profile.name === "string" ? profile.name : null,
    },
    githubOrgIds,
  );
  return userId;
}
