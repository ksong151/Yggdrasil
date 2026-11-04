import Link from "next/link";
import { signOut } from "../auth";

export function AppHeader({ orgId, userName }: { orgId: string; userName: string | null }) {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-3">
        <Link href={`/orgs/${orgId}`} className="font-semibold tracking-tight text-slate-900">
          Catalog <span className="font-normal text-slate-400">/ {orgId}</span>
        </Link>
        <nav className="flex gap-4 text-sm text-slate-600">
          <Link href={`/orgs/${orgId}`} className="hover:text-slate-900">
            Services
          </Link>
          <Link href={`/orgs/${orgId}/graph`} className="hover:text-slate-900">
            Dependency graph
          </Link>
        </nav>
        <form
          className="ml-auto flex items-center gap-3 text-sm text-slate-500"
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/signin" });
          }}
        >
          {userName && <span>{userName}</span>}
          <button
            type="submit"
            className="rounded px-2 py-1 hover:bg-slate-100 hover:text-slate-900"
          >
            Sign out
          </button>
        </form>
      </div>
    </header>
  );
}
