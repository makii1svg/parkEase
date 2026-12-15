import Link from "next/link";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col bg-slate-950 text-white">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-6 sm:px-8">
        <Link className="font-bold tracking-[0.14em]" href="/">
          PARKWISE
        </Link>
        <nav aria-label="Account" className="flex items-center gap-4 text-sm">
          <Link className="text-slate-200 hover:text-white" href="/login">
            Sign in
          </Link>
          <Link
            className="rounded-lg bg-cyan-500 px-4 py-2 font-semibold text-slate-950 hover:bg-cyan-400"
            href="/signup"
          >
            Create account
          </Link>
        </nav>
      </header>
      <section className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-5 pb-20 pt-10 sm:px-8">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300">
          Parking in Davao City
        </p>
        <h1 className="mt-5 max-w-3xl text-4xl font-semibold tracking-tight sm:text-6xl">
          A clearer way to find your next parking spot.
        </h1>
        <p className="mt-5 max-w-xl text-base leading-7 text-slate-300 sm:text-lg">
          PARKWISE brings local parking availability and reservations together
          in one simple place.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            className="rounded-lg bg-cyan-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-cyan-400"
            href="/signup"
          >
            Get started
          </Link>
          <Link
            className="rounded-lg border border-slate-600 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-900"
            href="/login"
          >
            Sign in
          </Link>
        </div>
      </section>
    </main>
  );
}
