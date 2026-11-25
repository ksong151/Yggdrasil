import { redirect } from "next/navigation";
import { signIn, signOut } from "../../auth";
import { githubLoginEnabled } from "../../lib/auth-env";
import { devLoginEnabled } from "../../lib/dev-mode";
import { getSessionUser } from "../../lib/session";

export const dynamic = "force-dynamic";

export default async function SignInPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { error } = await props.searchParams;
  const user = await getSessionUser();
  // With an error (e.g. no org), stay here so it's visible; "/" would send us straight back.
  if (user && !error) redirect("/");
  const devLogin = devLoginEnabled();
  const githubLogin = githubLoginEnabled();

  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold tracking-tight">Catalog</h1>
        <p className="mt-1 text-slate-600">
          The service catalog that builds itself from your repos: owners, dependencies and docs,
          each with the file it came from.
        </p>

        {devLogin && (
          <div
            role="note"
            className="mt-6 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            {githubLogin ? (
              <>
                <strong>Dev login is on (development only).</strong> The demo user sees the fixture
                data for the fictional Acme Outfitters org.
              </>
            ) : (
              <>
                <strong>Dev login — GitHub OAuth coming soon.</strong> This alpha runs on fixture
                data for the fictional Acme Outfitters org.
              </>
            )}
          </div>
        )}

        {error && (
          <p className="mt-4 text-sm text-red-700">
            {error === "no-org"
              ? "Your account isn't a member of any org connected to Catalog yet. If your org restricts OAuth apps, an org owner needs to approve Catalog on GitHub."
              : "Sign-in failed."}
          </p>
        )}

        {user ? (
          <form
            className="mt-6"
            action={async () => {
              "use server";
              await signOut({ redirectTo: "/signin" });
            }}
          >
            <button
              type="submit"
              className="w-full rounded-md border border-slate-300 px-4 py-2.5 font-medium hover:bg-slate-50"
            >
              Sign out
            </button>
          </form>
        ) : devLogin || githubLogin ? (
          <div className="mt-6 space-y-3">
            {githubLogin && (
              <form
                action={async () => {
                  "use server";
                  await signIn("github", { redirectTo: "/" });
                }}
              >
                <button
                  type="submit"
                  data-testid="github-login"
                  className="w-full rounded-md bg-slate-900 px-4 py-2.5 font-medium text-white hover:bg-slate-800"
                >
                  Sign in with GitHub
                </button>
              </form>
            )}
            {devLogin && (
              <form
                action={async () => {
                  "use server";
                  await signIn("dev", { redirectTo: "/" });
                }}
              >
                <button
                  type="submit"
                  data-testid="dev-login"
                  className="w-full rounded-md bg-emerald-700 px-4 py-2.5 font-medium text-white hover:bg-emerald-800"
                >
                  Sign in as Demo User
                </button>
                <p className="mt-2 text-center text-xs text-slate-500">
                  demo@example.com · member of acme
                </p>
              </form>
            )}
          </div>
        ) : (
          <p className="mt-6 text-sm text-slate-600">
            Sign-in isn&apos;t configured. Set <code>AUTH_GITHUB_ID</code> and{" "}
            <code>AUTH_GITHUB_SECRET</code> for GitHub sign-in, or <code>AUTH_DEV_MODE=1</code> for
            local development (see docs/alpha/RUN_LOCALLY.md).
          </p>
        )}
      </div>
    </main>
  );
}
