import Link from "next/link";

export default function UnauthorizedPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-5">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-xl font-semibold text-slate-950">Access denied</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          This account does not have permission to open that workspace.
        </p>
        <Link
          className="mt-5 inline-flex font-semibold text-cyan-800 underline-offset-4 hover:underline"
          href="/"
        >
          Return to PARKWISE
        </Link>
      </section>
    </main>
  );
}
