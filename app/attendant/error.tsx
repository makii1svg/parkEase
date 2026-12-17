"use client";

import { useEffect } from "react";

export default function AttendantError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Attendant page failed:", error);
  }, [error]);

  return (
    <main className="flex h-full items-center justify-center bg-slate-50 px-4 py-8">
      <section
        aria-labelledby="attendant-error-heading"
        className="w-full max-w-lg rounded-2xl border border-rose-200 bg-white p-6 shadow-sm"
      >
        <h1
          className="text-xl font-bold text-slate-950"
          id="attendant-error-heading"
        >
          This page could not be loaded
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Please try again. If the problem continues, contact an administrator.
        </p>
        <button
          className="mt-5 min-h-12 rounded-lg bg-teal-900 px-5 font-bold text-white hover:bg-teal-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-900"
          onClick={() => reset()}
          type="button"
        >
          Try again
        </button>
      </section>
    </main>
  );
}
