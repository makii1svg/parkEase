import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-5">
      <section
        aria-labelledby="not-found-heading"
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8"
      >
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-cyan-700">
          PARKWISE
        </p>
        <h1
          className="mt-3 text-3xl font-semibold text-slate-950"
          id="not-found-heading"
        >
          Page not found
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          The page you requested does not exist or may have moved.
        </p>
        <Link
          className="mt-6 inline-block rounded-lg bg-slate-950 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800"
          href="/"
        >
          Return home
        </Link>
      </section>
    </main>
  );
}
