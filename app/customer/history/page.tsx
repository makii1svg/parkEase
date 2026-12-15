import { Suspense } from "react";
import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";
import { createClient } from "../../../lib/supabase/server";

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});

export default async function CustomerHistoryPage() {
  await connection();
  await requireRole("customer");

  return (
    <main className="h-full overflow-hidden bg-slate-50 px-4 py-5 sm:px-8">
      <div className="mx-auto flex h-full max-w-5xl flex-col">
        <header>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-indigo-700">
            PARKWISE · Trip companion
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-950 sm:text-3xl">
            History
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Completed, cancelled, and expired parking records.
          </p>
        </header>
        <Suspense
          fallback={
            <p className="mt-5 rounded-xl bg-white p-6 text-sm text-slate-600" role="status">
              Loading history...
            </p>
          }
        >
          <CustomerHistory />
        </Suspense>
      </div>
    </main>
  );
}

async function CustomerHistory() {
  await connection();
  const profile = await requireRole("customer");
  const supabase = await createClient();
  const { data: reservations, error } = await supabase
    .from("reservations")
    .select(
      "id, slot_id, reservation_code, status, fee_php, reserved_at, entry_at, exit_at",
    )
    .eq("customer_id", profile.user_id)
    .in("status", ["completed", "cancelled", "expired"])
    .order("reserved_at", { ascending: false });

  if (error) {
    throw new Error(`Could not load parking history: ${error.message}`);
  }

  if (reservations.length === 0) {
    return (
      <p className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-white p-7 text-center text-sm text-slate-600">
        No completed or cancelled parking history yet.
      </p>
    );
  }

  const slotIds = [...new Set(reservations.map((reservation) => reservation.slot_id))];
  const { data: slots, error: slotError } = await supabase
    .from("slots")
    .select("id, code, location_id")
    .in("id", slotIds);
  if (slotError) {
    throw new Error(`Could not load history slots: ${slotError.message}`);
  }
  const locationIds = [...new Set(slots.map((slot) => slot.location_id))];
  const { data: locations, error: locationError } = await supabase
    .from("locations")
    .select("id, name")
    .in("id", locationIds);
  if (locationError) {
    throw new Error(`Could not load history locations: ${locationError.message}`);
  }

  const slotById = new Map(slots.map((slot) => [slot.id, slot]));
  const locationById = new Map(
    locations.map((location) => [location.id, location.name]),
  );

  return (
    <section className="mt-5 min-h-0 flex-1 overflow-y-auto pr-1">
      <div className="grid gap-4 xl:grid-cols-2">
        {reservations.map((reservation) => {
          const slot = slotById.get(reservation.slot_id);
          return (
            <article
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              key={reservation.id}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-slate-950">
                    {slot
                      ? locationById.get(slot.location_id) ?? "Unknown"
                      : "Unknown"} · {slot?.code ?? "Unknown"}
                  </h2>
                  <p className="mt-1 break-all font-mono text-xs text-slate-500">
                    {reservation.reservation_code}
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700">
                  {reservation.status}
                </span>
              </div>
              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-slate-500">Reserved</dt>
                  <dd className="mt-1 text-slate-900">
                    {dateFormatter.format(new Date(reservation.reserved_at))}
                  </dd>
                </div>
                {reservation.entry_at && (
                  <div>
                    <dt className="text-slate-500">Entry</dt>
                    <dd className="mt-1 text-slate-900">
                      {dateFormatter.format(new Date(reservation.entry_at))}
                    </dd>
                  </div>
                )}
                {reservation.exit_at && (
                  <div>
                    <dt className="text-slate-500">Exit</dt>
                    <dd className="mt-1 text-slate-900">
                      {dateFormatter.format(new Date(reservation.exit_at))}
                    </dd>
                  </div>
                )}
                {reservation.fee_php !== null && (
                  <div>
                    <dt className="text-slate-500">Fee</dt>
                    <dd className="mt-1 text-slate-900">
                      PHP {reservation.fee_php.toFixed(2)}
                    </dd>
                  </div>
                )}
              </dl>
            </article>
          );
        })}
      </div>
    </section>
  );
}
