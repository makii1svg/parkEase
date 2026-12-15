import Link from "next/link";
import { connection } from "next/server";
import { requireRole } from "../../lib/auth";

const links = [
  { href: "/customer/locations", label: "Locations", description: "Browse open parking and reserve a slot." },
  { href: "/customer/vehicles", label: "My vehicles", description: "Manage vehicles and QR codes." },
  { href: "/customer/reservations", label: "Reservations", description: "View and cancel active reservations." },
  { href: "/customer/parking", label: "Current parking", description: "Track active sessions and estimated fees." },
  { href: "/customer/history", label: "History", description: "Review completed and cancelled parking." },
  { href: "/customer/profile", label: "Profile", description: "View account details." },
] as const;

export default async function CustomerHomePage() {
  await connection();
  await requireRole("customer");

  return (
    <main className="h-full overflow-hidden bg-slate-50 px-4 py-5 sm:px-8">
      <div className="mx-auto flex h-full max-w-6xl flex-col">
        <header>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-indigo-700">
            PARKWISE · Trip companion
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-950 sm:text-3xl">
            Home
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Choose one task to continue.
          </p>
        </header>

        <div className="mt-6 grid min-h-0 flex-1 gap-4 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-3">
          {links.map((link) => (
            <Link
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-300 hover:bg-indigo-50/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
              href={link.href}
              key={link.href}
            >
              <h2 className="font-semibold text-slate-950">{link.label}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {link.description}
              </p>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
