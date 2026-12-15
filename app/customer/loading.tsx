export default function CustomerLoading() {
  return (
    <main className="h-full overflow-hidden bg-slate-50 px-4 py-10">
      <div className="mx-auto max-w-5xl">
        <p
          className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600"
          role="status"
        >
          Loading customer workspace...
        </p>
      </div>
    </main>
  );
}
