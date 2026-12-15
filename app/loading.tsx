export default function Loading() {
  return (
    <main
      className="flex min-h-screen items-center justify-center bg-slate-50 px-5"
      role="status"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="h-3 w-24 animate-pulse rounded-full bg-cyan-100" />
        <div className="mt-4 h-7 w-48 animate-pulse rounded-lg bg-slate-200" />
        <div className="mt-3 h-4 w-full animate-pulse rounded bg-slate-100" />
        <p className="mt-6 text-sm font-medium text-slate-600">
          Loading PARKWISE...
        </p>
      </div>
    </main>
  );
}
