import Link from "next/link";
import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";
import type { UserRole } from "../../../lib/database.types";
import { createClient } from "../../../lib/supabase/server";
import { AttendantUserForm } from "./user-form";

const roleLabels = {
  admin: "Administrator",
  attendant: "Attendant",
  customer: "Customer",
} as const;

function formatUserName(profile: {
  full_name: string;
  last_name: string | null;
  middle_name: string | null;
  first_name: string | null;
}): string {
  if (!profile.last_name || !profile.first_name) {
    return profile.full_name;
  }

  const firstNames = [profile.first_name, profile.middle_name]
    .filter((part): part is string => Boolean(part))
    .join(" ");

  return `${profile.last_name}, ${firstNames}`;
}

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ role?: string }>;
}) {
  await connection();
  await requireRole("admin");
  const params = await searchParams;
  const supabase = await createClient();
  const role: UserRole | undefined =
    ["admin", "attendant", "customer"].includes(params.role ?? "")
    ? (params.role as UserRole)
    : undefined;

  let query = supabase
    .from("profiles")
    .select("user_id, email, full_name, last_name, middle_name, first_name, role, created_at")
    .order("created_at", { ascending: false });
  if (role) {
    query = query.eq("role", role);
  }

  const { data: profiles, error } = await query;
  if (error) {
    throw new Error(`Could not load users: ${error.message}`);
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <header>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-700">PARKWISE · Administration</p>
          <h1 className="mt-2 text-2xl font-semibold text-slate-950 sm:text-3xl">Users</h1>
          <p className="mt-1 text-sm text-slate-600">View users and create Attendant accounts. Roles cannot be changed from this page.</p>
        </header>

        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold text-slate-950">Create attendant account</h2>
          <p className="mt-1 text-sm text-slate-600">The account is confirmed immediately and assigned the Attendant role.</p>
          <div className="mt-5"><AttendantUserForm /></div>
        </section>

        <form className="mt-6 flex flex-wrap gap-3 rounded-2xl border border-slate-200 bg-white p-4" method="get">
          <label className="text-xs font-semibold text-slate-700">
            Role
            <select className="mt-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm" defaultValue={role ?? ""} name="role">
              <option value="">All roles</option>
              <option value="admin">Administrator</option>
              <option value="attendant">Attendant</option>
              <option value="customer">Customer</option>
            </select>
          </label>
          <button className="mt-5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white" type="submit">Filter</button>
          <Link className="mt-5 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700" href="/admin/users">Clear</Link>
        </form>

        {profiles.length === 0 ? (
          <p className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">No users match this role.</p>
        ) : (
          <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Role</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {profiles.map((profile) => (
                    <tr key={profile.user_id}>
                      <td className="px-4 py-3 font-medium text-slate-950">{formatUserName(profile)}</td>
                      <td className="px-4 py-3 text-slate-700">{profile.email}</td>
                      <td className="px-4 py-3"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">{roleLabels[profile.role]}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
