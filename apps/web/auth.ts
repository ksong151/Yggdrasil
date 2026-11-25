import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import GitHub from "next-auth/providers/github";
import { prisma, syncGitHubUser } from "@catalog/db";
import { githubLoginEnabled } from "./lib/auth-env";
import { DEMO_EMAIL, devLoginEnabled } from "./lib/dev-mode";
import { fetchGitHubOrgs } from "./lib/github";
import { catalogUserForGitHub } from "./lib/github-signin";

const devProvider = Credentials({
  id: "dev",
  name: "Dev login",
  credentials: {},
  // No password: dev mode only, and it can only ever sign in as the seeded demo user.
  authorize: async () => {
    const user = await prisma.user.findUnique({ where: { email: DEMO_EMAIL } });
    return user ? { id: user.id, email: user.email, name: user.name } : null;
  },
});

const githubProvider = GitHub({
  clientId: process.env.AUTH_GITHUB_ID,
  clientSecret: process.env.AUTH_GITHUB_SECRET,
  // Only read:org (private org memberships). The public profile needs no scope, and
  // no email is requested: GitHub can return unverified ones, and nothing needs it.
  authorization: { params: { scope: "read:org" } },
});

const providers = [
  ...(devLoginEnabled() ? [devProvider] : []),
  ...(githubLoginEnabled() ? [githubProvider] : []),
];

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  // Memberships refresh at sign-in, so keep sessions short: someone removed from a
  // GitHub org loses access within 12 hours instead of the 30-day default.
  session: { strategy: "jwt", maxAge: 12 * 60 * 60 },
  pages: { signIn: "/signin" },
  // No `trustHost: true`: Auth.js then trusts the request's Host header only in
  // development, and in production uses AUTH_URL for every redirect.
  callbacks: {
    async jwt({ token, user, account, profile }) {
      if (account?.provider === "github" && profile) {
        token.uid = await catalogUserForGitHub(profile, account.access_token, {
          fetchOrgs: (accessToken) => fetchGitHubOrgs(accessToken),
          syncUser: syncGitHubUser,
          logError: (message) => console.error(message),
        });
        return token;
      }
      if (user?.id) token.uid = user.id;
      return token;
    },
    session({ session, token }) {
      if (typeof token.uid === "string") session.user.id = token.uid;
      return session;
    },
  },
});
