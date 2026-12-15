import Link from "next/link";
import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";
import { createClient } from "../../../lib/supabase/server";

const sessionStatuses = ["occupied", "awaiting_payment", "completed"] as const;
type SessionStatus = (typeof sessionStatuses)[number];

const statusLabels: Record<SessionStatus, string> = {
  occupied: "Occupied",
  awaiting_payment: "Awaiting payment",
  completed: "Completed",
};

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});

export default async function AdminSessionsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; location?: string }>;
}) {
  await connection();
  await requireRole("admin");
  const params = await searchParams;
  const supabase = await createClient();
  const status = sessionStatuses.includes(params.status as SessionStatus)
    ? (params.status as SessionStatus)
    : undefined;

  let slotIds: string[] | undefined;
  if (params.location) {
    const { data, error } = await supabase
      .from("slots")
      .select("id")
      .eq("location_id", params.location);
    if (error) {
      throw new Error(`Could not load location slots: ${error.message}`);
    }
    slotIds = data.map((slot) => slot.id);
  }

  let query = supabase
    .from("reservations")
    .select(
      "id, customer_id, slot_id, reservation_code, status, entry_at, exit_at, fee_php, hourly_rate_php",
    )
    .in("status", [...sessionStatuses])
    .order("entry_at", { ascending: false });

  if (status) {
    query = query.eq("status", status);
  }
  if (slotIds) {
    query = query.in("slot_id", slotIds);
  }

  const [sessionsResult, locationsResult] = await Promise.all([
    query,
    supabase.from("locations").select("id, name").order("name"),
  ]);
  if (sessionsResult.error) {
    throw new Error(`Could not load sessions: ${sessionsResult.error.message}`);
  }
  if (locationsResult.error) {
    throw new Error(`Could not load locations: ${locationsResult.error.message}`);
  }

  const slotIdsForRows = [
    ...new Set(sessionsResult.data.map((session) => session.slot_id)),
  ];
  const customerIds = [
    ...new Set(sessionsResult.data.map((session) => session.customer_id)),
  ];
  const [slotsResult, profilesResult] = await Promise.all([
    slotIdsForRows.length
      ? supabase
          .from("slots")
          .select("id, code, location_id")
          .in("id", slotIdsForRows)
      : Promise.resolve({ data: [], error: null }),
    customerIds.length
      ? supabase
          .from("profiles")
          .select("user_id, full_name")
          .in("user_id", customerIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (slotsResult.error) {
    throw new Error(`Could not load session slots: ${slotsResult.error.message}`);
  }
  if (profilesResult.error) {
    throw new Error(`Could not load session customers: ${profilesResult.error.message}`);
  }

  const slotById = new Map(slotsResult.data.map((slot) => [slot.id, slot]));
  const profileById = new Map(
    profilesResult.data.map((profile) => [profile.user_id, profile.full_name]),
  );
  const locationById = new Map(
    locationsResult.data.map((location) => [location.id, location.name]),
  );

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <header>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-700">PARKWISE · Administration</p>
          <h1 className="mt-2 text-2xl font-semibold text-slate-950 sm:text-3xl">Parking sessions</h1>
          <p className="mt-1 text-sm text-slate-600">View active and completed parking sessions.</p>
        </header>
        <form className="mt-6 flex flex-wrap gap-3 rounded-2xl border border-slate-200 bg-white p-4" method="get">
          <label className="text-xs font-semibold text-slate-700">
            Status
            <select className="mt-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm" defaultValue={status ?? ""} name="status">
              <option value="">All sessions</option>
              {sessionStatuses.map((value) => (
                <option key={value} value={value}>{statusLabels[value]}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-700">
            Location
            <select className="mt-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm" defaultValue={params.location ?? ""} name="location">
              <option value="">All locations</option>
              {locationsResult.data.map((location) => (
                <option key={location.id} value={location.id}>{location.name}</option>
              ))}
            </select>
          </label>
          <button className="mt-5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white" type="submit">Filter</button>
          <Link className="mt-5 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700" href="/admin/sessions">Clear</Link>
        </form>

        {sessionsResult.data.length === 0 ? (
          <p className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">No parking sessions match these filters.</p>
        ) : (
          <section className="mt-6 grid gap-4 lg:grid-cols-2">
            {sessionsResult.data.map((session) => {
              const slot = slotById.get(session.slot_id);
              const sessionStatus = session.status as SessionStatus;
              return (
                <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" key={session.id}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-semibold text-slate-950">{slot ? locationById.get(slot.location_id) ?? "Unknown" : "Unknown"} · {slot?.code ?? "Unknown"}</h2>
                      <p className="mt-1 text-sm text-slate-600">{profileById.get(session.customer_id) ?? "Unknown customer"}</p>
                    </div>
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{statusLabels[sessionStatus]}</span>
                  </div>
                  <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                    <div><dt className="text-slate-500">Entry</dt><dd className="mt-1 text-slate-900">{session.entry_at ? dateFormatter.format(new Date(session.entry_at)) : "Not entered"}</dd></div>
                    <div><dt className="text-slate-500">Exit</dt><dd className="mt-1 text-slate-900">{session.exit_at ? dateFormatter.format(new Date(session.exit_at)) : "Still parked"}</dd></div>
                    <div><dt className="text-slate-500">Hourly rate</dt><dd className="mt-1 text-slate-900">PHP {session.hourly_rate_php.toFixed(2)}</dd></div>
                    <div><dt className="text-slate-500">Fee</dt><dd className="mt-1 text-slate-900">{session.fee_php === null ? "Pending" : `PHP ${session.fee_php.toFixed(2)}`}</dd></div>
                  </dl>
                  <p className="mt-3 break-all font-mono text-xs text-slate-500">{session.reservation_code}</p>
                </article>
              );
            })}
          </section>
        )}
      </div>
    </main>
  );
}
