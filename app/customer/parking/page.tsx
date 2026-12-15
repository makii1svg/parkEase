import { Suspense } from "react";
import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";
import { createClient } from "../../../lib/supabase/server";
import { ParkingTimer } from "./parking-timer";

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});

export default async function CustomerParkingPage() {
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
            Current parking
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Running timers and estimated fees for active sessions.
          </p>
        </header>
        <Suspense
          fallback={
            <p className="mt-5 rounded-xl bg-white p-6 text-sm text-slate-600" role="status">
              Loading active parking...
            </p>
          }
        >
          <ActiveParking />
        </Suspense>
      </div>
    </main>
  );
}

async function ActiveParking() {
  await connection();
  const profile = await requireRole("customer");
  const supabase = await createClient();
  const { data: reservations, error } = await supabase
    .from("reservations")
    .select(
      "id, slot_id, reservation_code, status, hourly_rate_php, fee_php, reserved_at, start_at, end_at, entry_at",
    )
    .eq("customer_id", profile.user_id)
    .in("status", ["reserved", "occupied", "awaiting_payment"])
    .order("reserved_at", { ascending: false });

  if (error) {
    throw new Error(`Could not load active parking: ${error.message}`);
  }

  if (reservations.length === 0) {
    return (
      <p className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-white p-7 text-center text-sm text-slate-600">
        You do not have any active parking sessions.
      </p>
    );
  }

  const slotIds = [...new Set(reservations.map((reservation) => reservation.slot_id))];
  const { data: slots, error: slotError } = await supabase
    .from("slots")
    .select("id, code, location_id")
    .in("id", slotIds);
  if (slotError) {
    throw new Error(`Could not load active parking slots: ${slotError.message}`);
  }
  const locationIds = [...new Set(slots.map((slot) => slot.location_id))];
  const { data: locations, error: locationError } = await supabase
    .from("locations")
    .select("id, name")
    .in("id", locationIds);
  if (locationError) {
    throw new Error(`Could not load active parking locations: ${locationError.message}`);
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
          const locationName = slot
            ? locationById.get(slot.location_id) ?? "Unknown location"
            : "Unknown location";
          return (
            <article
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              key={reservation.id}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-slate-950">
                    {locationName} · {slot?.code ?? "Unknown slot"}
                  </h2>
                  <p className="mt-1 break-all font-mono text-xs text-slate-500">
                    {reservation.reservation_code}
                  </p>
                </div>
                <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-800">
                  {reservation.status === "occupied"
                    ? "Parked"
                    : reservation.status === "awaiting_payment"
                      ? "Awaiting payment"
                      : "Reserved"}
                </span>
              </div>
              {reservation.entry_at && reservation.status === "occupied" ? (
                <ParkingTimer
                  entryAt={reservation.entry_at}
                  hourlyRatePhp={reservation.hourly_rate_php}
                />
              ) : reservation.status === "awaiting_payment" &&
                reservation.fee_php !== null ? (
                <p className="mt-4 rounded-xl bg-slate-100 p-4 text-sm font-semibold text-slate-950">
                  Fee: PHP {reservation.fee_php.toFixed(2)}
                </p>
              ) : (
                <p className="mt-4 text-sm text-slate-600">
                  Scheduled start:{" "}
                  {reservation.start_at
                    ? dateFormatter.format(new Date(reservation.start_at))
                    : "Immediate reservation"}
                </p>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
