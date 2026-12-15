export default function AdminLogsLoading() {
  return (
    <main className="h-full overflow-hidden bg-slate-50 px-4 py-5 sm:px-8">
      <div className="mx-auto flex h-full max-w-6xl flex-col">
        <p
          className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600"
          role="status"
        >
          Loading activity logs...
        </p>
      </div>
    </main>
  );
}
