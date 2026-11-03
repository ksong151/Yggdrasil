import { redirect } from "next/navigation";
import { signIn } from "../../auth";
import { devLoginEnabled } from "../../lib/dev-mode";
import { getSessionUser } from "../../lib/session";

export const dynamic = "force-dynamic";

export default async function SignInPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (await getSessionUser()) redirect("/");
  const { error } = await props.searchParams;
  const devLogin = devLoginEnabled();

  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold tracking-tight">Catalog</h1>
        <p className="mt-1 text-slate-600">
          The service catalog that builds itself from your repos: owners, dependencies and docs,
          each with the file it came from.
        </p>

        <div
          role="note"
          className="mt-6 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <strong>Dev login — GitHub OAuth coming soon.</strong> This alpha runs on fixture data for
          the fictional Acme Outfitters org.
        </div>

        {error && (
          <p className="mt-4 text-sm text-red-700">
            {error === "no-org" ? "Your account isn't a member of any org yet." : "Sign-in failed."}
          </p>
        )}

        {devLogin ? (
          <form
            className="mt-6"
            action={async () => {
              "use server";
              await signIn("dev", { redirectTo: "/" });
            }}
          >
            <button
              type="submit"
              className="w-full rounded-md bg-emerald-700 px-4 py-2.5 font-medium text-white hover:bg-emerald-800"
            >
              Sign in as Demo User
            </button>
            <p className="mt-2 text-center text-xs text-slate-500">
              demo@example.com · member of acme
            </p>
          </form>
        ) : (
          <p className="mt-6 text-sm text-slate-600">
            Sign-in isn&apos;t configured. For local development set <code>AUTH_DEV_MODE=1</code>{" "}
            (see docs/alpha/RUN_LOCALLY.md).
          </p>
        )}
      </div>
    </main>
  );
}
