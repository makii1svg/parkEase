import Link from "next/link";
import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";
import type { Database } from "../../../lib/database.types";
import { createClient } from "../../../lib/supabase/server";
import { CancelReservationForm } from "../cancel-reservation-form";

type ReservationStatus =
  Database["public"]["Tables"]["reservations"]["Row"]["status"];

const reservationStatuses: ReservationStatus[] = [
  "reserved",
  "occupied",
  "awaiting_payment",
  "completed",
  "cancelled",
  "expired",
];

const statusLabels: Record<ReservationStatus, string> = {
  reserved: "Reserved",
  occupied: "Occupied",
  awaiting_payment: "Awaiting payment",
  completed: "Completed",
  cancelled: "Cancelled",
  expired: "Expired",
};

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});

function isReservationStatus(value: string): value is ReservationStatus {
  return reservationStatuses.includes(value as ReservationStatus);
}

function manilaDate(value: string): string {
  return new Date(`${value}T00:00:00+08:00`).toISOString();
}

export default async function AdminReservationsPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    location?: string;
    from?: string;
    to?: string;
  }>;
}) {
  await connection();
  await requireRole("admin");
  const params = await searchParams;
  const supabase = await createClient();

  const status = params.status && isReservationStatus(params.status)
    ? params.status
    : undefined;
  const locationId = params.location || undefined;
  const from = params.from ? manilaDate(params.from) : undefined;
  const to = params.to
    ? new Date(`${params.to}T23:59:59.999+08:00`).toISOString()
    : undefined;

  let slotIds: string[] | undefined;
  if (locationId) {
    const { data: locationSlots, error } = await supabase
      .from("slots")
      .select("id")
      .eq("location_id", locationId);
    if (error) {
      throw new Error(`Could not load location slots: ${error.message}`);
    }
    slotIds = locationSlots.map((slot) => slot.id);
  }

  let reservationsQuery = supabase
    .from("reservations")
    .select(
      "id, customer_id, slot_id, reservation_code, status, reserved_at, start_at, end_at, entry_at, exit_at, fee_php, cancellation_reason",
    )
    .order("reserved_at", { ascending: false });

  if (status) {
    reservationsQuery = reservationsQuery.eq("status", status);
  }
  if (slotIds) {
    reservationsQuery = reservationsQuery.in("slot_id", slotIds);
  }
  if (from) {
    reservationsQuery = reservationsQuery.gte("reserved_at", from);
  }
  if (to) {
    reservationsQuery = reservationsQuery.lte("reserved_at", to);
  }

  const [reservationsResult, locationsResult] = await Promise.all([
    reservationsQuery,
    supabase.from("locations").select("id, name").order("name"),
  ]);

  if (reservationsResult.error) {
    throw new Error(
      `Could not load reservations: ${reservationsResult.error.message}`,
    );
  }
  if (locationsResult.error) {
    throw new Error(
      `Could not load locations: ${locationsResult.error.message}`,
    );
  }

  const customerIds = [
    ...new Set(reservationsResult.data.map((row) => row.customer_id)),
  ];
  const slotIdsForRows = [
    ...new Set(reservationsResult.data.map((row) => row.slot_id)),
  ];
  const [profilesResult, slotsResult] = await Promise.all([
    customerIds.length
      ? supabase
          .from("profiles")
          .select("user_id, full_name, email")
          .in("user_id", customerIds)
      : Promise.resolve({ data: [], error: null }),
    slotIdsForRows.length
      ? supabase
          .from("slots")
          .select("id, code, location_id")
          .in("id", slotIdsForRows)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (profilesResult.error) {
    throw new Error(`Could not load customers: ${profilesResult.error.message}`);
  }
  if (slotsResult.error) {
    throw new Error(`Could not load slots: ${slotsResult.error.message}`);
  }

  const profileById = new Map(
    profilesResult.data.map((profile) => [profile.user_id, profile]),
  );
  const slotById = new Map(
    slotsResult.data.map((slot) => [slot.id, slot]),
  );
  const locationById = new Map(
    locationsResult.data.map((location) => [location.id, location.name]),
  );

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <header>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-700">
            PARKWISE · Administration
          </p>
          <h1 className="mt-2 text-2xl font-semibold text-slate-950 sm:text-3xl">
            Reservations
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Filter reservations and cancel only reservations that have not
            entered.
          </p>
        </header>

        <form className="mt-6 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5" method="get">
          <label className="text-xs font-semibold text-slate-700">
            Status
            <select className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" defaultValue={status ?? ""} name="status">
              <option value="">All statuses</option>
              {reservationStatuses.map((value) => (
                <option key={value} value={value}>{statusLabels[value]}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-700">
            Location
            <select className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" defaultValue={locationId ?? ""} name="location">
              <option value="">All locations</option>
              {locationsResult.data.map((location) => (
                <option key={location.id} value={location.id}>{location.name}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-700">
            From
            <input className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" defaultValue={params.from ?? ""} name="from" type="date" />
          </label>
          <label className="text-xs font-semibold text-slate-700">
            To
            <input className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" defaultValue={params.to ?? ""} name="to" type="date" />
          </label>
          <div className="flex items-end gap-2">
            <button className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white" type="submit">Filter</button>
            <Link className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700" href="/admin/reservations">Clear</Link>
          </div>
        </form>

        {reservationsResult.data.length === 0 ? (
          <p className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
            No reservations match these filters.
          </p>
        ) : (
          <section className="mt-6 space-y-4">
            {reservationsResult.data.map((reservation) => {
              const profile = profileById.get(reservation.customer_id);
              const slot = slotById.get(reservation.slot_id);
              const locationName = slot
                ? locationById.get(slot.location_id) ?? "Unknown"
                : "Unknown";

              return (
                <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" key={reservation.id}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-semibold text-slate-950">{locationName} · {slot?.code ?? "Unknown slot"}</h2>
                      <p className="mt-1 text-sm text-slate-600">{profile?.full_name ?? "Unknown customer"} · {profile?.email ?? "Unknown email"}</p>
                      <p className="mt-1 break-all font-mono text-xs text-slate-500">{reservation.reservation_code}</p>
                    </div>
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{statusLabels[reservation.status]}</span>
                  </div>
                  <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                    <div><dt className="text-slate-500">Reserved</dt><dd className="mt-1 text-slate-900">{dateFormatter.format(new Date(reservation.reserved_at))}</dd></div>
                    {reservation.start_at && <div><dt className="text-slate-500">Scheduled start</dt><dd className="mt-1 text-slate-900">{dateFormatter.format(new Date(reservation.start_at))}</dd></div>}
                    {reservation.entry_at && <div><dt className="text-slate-500">Entry</dt><dd className="mt-1 text-slate-900">{dateFormatter.format(new Date(reservation.entry_at))}</dd></div>}
                    {reservation.fee_php !== null && <div><dt className="text-slate-500">Fee</dt><dd className="mt-1 text-slate-900">PHP {reservation.fee_php.toFixed(2)}</dd></div>}
                  </dl>
                  {reservation.status === "reserved" && (
                    <CancelReservationForm reservationId={reservation.id} />
                  )}
                  {reservation.cancellation_reason && (
                    <p className="mt-3 text-xs text-slate-600">Reason: {reservation.cancellation_reason}</p>
                  )}
                </article>
              );
            })}
          </section>
        )}
      </div>
    </main>
  );
}
