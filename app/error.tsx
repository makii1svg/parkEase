"use client";

import Link from "next/link";

export default function ErrorPage({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-5">
      <section
        aria-labelledby="error-heading"
        className="w-full max-w-lg rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm sm:p-8"
        role="alert"
      >
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-red-700">
          PARKWISE
        </p>
        <h1
          className="mt-3 text-2xl font-semibold text-slate-950"
          id="error-heading"
        >
          Something went wrong
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          The page could not load. Please try again or return to the home page.
        </p>
        {error.digest && (
          <p className="mt-3 text-xs text-slate-400">Error ID: {error.digest}</p>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            className="rounded-lg bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            onClick={retry}
            type="button"
          >
            Try again
          </button>
          <Link
            className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            href="/"
          >
            Go to home
          </Link>
        </div>
      </section>
    </main>
  );
}
