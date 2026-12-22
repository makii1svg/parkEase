import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";

export default async function CustomerProfilePage() {
  await connection();
  const profile = await requireRole("customer");

  return (
    <main className="h-full overflow-hidden bg-slate-50 px-4 py-5 sm:px-8">
      <div className="mx-auto flex h-full max-w-3xl flex-col">
        <header>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-indigo-700">
            PARKWISE · Trip companion
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-950 sm:text-3xl">
            Profile
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Your PARKWISE account details.
          </p>
        </header>

        <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <dl className="grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-sm text-slate-500">Last name</dt>
              <dd className="mt-1 font-semibold text-slate-950">
                {profile.last_name || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-slate-500">Middle name</dt>
              <dd className="mt-1 font-semibold text-slate-950">
                {profile.middle_name || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-slate-500">First name</dt>
              <dd className="mt-1 font-semibold text-slate-950">
                {profile.first_name || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-slate-500">Full name</dt>
              <dd className="mt-1 font-semibold text-slate-950">
                {profile.full_name}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-slate-500">Email</dt>
              <dd className="mt-1 font-semibold text-slate-950">
                {profile.email}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-slate-500">Role</dt>
              <dd className="mt-1 font-semibold capitalize text-slate-950">
                {profile.role}
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </main>
  );
}
