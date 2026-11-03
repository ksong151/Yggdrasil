import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@catalog/db";
import { DEMO_EMAIL, devLoginEnabled } from "./lib/dev-mode";

const providers = devLoginEnabled()
  ? [
      Credentials({
        id: "dev",
        name: "Dev login",
        credentials: {},
        // No password: dev mode only, and it can only ever sign in as the seeded demo user.
        authorize: async () => {
          const user = await prisma.user.findUnique({ where: { email: DEMO_EMAIL } });
          return user ? { id: user.id, email: user.email, name: user.name } : null;
        },
      }),
    ]
  : [];

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  session: { strategy: "jwt" },
  pages: { signIn: "/signin" },
  trustHost: true,
  callbacks: {
    jwt({ token, user }) {
      if (user?.id) token.uid = user.id;
      return token;
    },
    session({ session, token }) {
      if (typeof token.uid === "string") session.user.id = token.uid;
      return session;
    },
  },
});
