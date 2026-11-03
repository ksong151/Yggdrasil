import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-6 py-24 text-center">
      <p className="text-sm font-semibold text-emerald-700">404</p>
      <h1 className="mt-2 text-2xl font-semibold">Not found</h1>
      <p className="mt-2 text-slate-600">
        There&apos;s no service or org with that id, or you&apos;re not a member of its org.
      </p>
      <Link href="/" className="mt-6 inline-block text-emerald-800 hover:underline">
        Back to the catalog
      </Link>
    </main>
  );
}
