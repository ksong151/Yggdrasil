// Catalog users who sign in with GitHub, and their org memberships.
import { prisma } from "./client";

export interface GitHubIdentity {
  /** GitHub's numeric user id, as a string. Stable across username changes. */
  githubId: string;
  login: string;
  name: string | null;
}

/** Membership changes that make `current` equal `wanted` (both Catalog org ids). */
export function planMemberships(
  current: readonly string[],
  wanted: readonly string[],
): { add: string[]; remove: string[] } {
  const want = new Set(wanted);
  const have = new Set(current);
  return {
    add: [...want].filter((id) => !have.has(id)).sort(),
    remove: [...have].filter((id) => !want.has(id)).sort(),
  };
}

/**
 * Create or update the Catalog user for a GitHub identity, matched by GitHub
 * user id only. With `githubOrgIds` (GitHub's numeric org ids), memberships are
 * set to exactly the Catalog orgs connected to those GitHub orgs; with `null`
 * (GitHub's org list was unavailable), existing memberships are kept.
 *
 * Orgs are matched on GitHub's numeric id, never the login: a renamed org's old
 * login can be registered by someone else. No email is stored (GitHub can return
 * unverified addresses, and nothing needs it).
 */
export async function syncGitHubUser(
  identity: GitHubIdentity,
  githubOrgIds: readonly string[] | null,
): Promise<{ userId: string; orgIds: string[] }> {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.upsert({
      where: { githubId: identity.githubId },
      create: { githubId: identity.githubId, githubLogin: identity.login, name: identity.name },
      update: { githubLogin: identity.login, name: identity.name },
    });

    const current = (
      await tx.membership.findMany({ where: { userId: user.id }, select: { orgId: true } })
    ).map((m) => m.orgId);
    if (githubOrgIds === null) return { userId: user.id, orgIds: [...current].sort() };

    const connected = githubOrgIds.length
      ? await tx.org.findMany({
          where: { githubOrgId: { in: [...githubOrgIds] } },
          select: { id: true },
        })
      : [];
    const wanted = connected.map((o) => o.id);
    const { add, remove } = planMemberships(current, wanted);
    if (remove.length > 0) {
      await tx.membership.deleteMany({ where: { userId: user.id, orgId: { in: remove } } });
    }
    if (add.length > 0) {
      // skipDuplicates: two simultaneous first sign-ins must not fail on the primary key.
      await tx.membership.createMany({
        data: add.map((orgId) => ({ userId: user.id, orgId })),
        skipDuplicates: true,
      });
    }
    return { userId: user.id, orgIds: [...wanted].sort() };
  });
}
