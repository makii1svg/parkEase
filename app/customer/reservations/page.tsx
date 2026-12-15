import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { Suspense } from "react";
import { connection } from "next/server";
import type { Database } from "../../../lib/database.types";
import { requireRole } from "../../../lib/auth";
import { createClient } from "../../../lib/supabase/server";
import { CancelReservationForm } from "../cancel-reservation-form";

type SlotSummary = Pick<
  Database["public"]["Tables"]["slots"]["Row"],
  "id" | "code" | "location_id"
>;

type LocationSummary = Pick<
  Database["public"]["Tables"]["locations"]["Row"],
  "id" | "name" | "address"
>;

const reservationStatusClasses = {
  reserved: "bg-amber-50 text-amber-900",
  occupied: "bg-cyan-50 text-cyan-900",
  awaiting_payment: "bg-violet-50 text-violet-900",
  completed: "bg-emerald-50 text-emerald-900",
  cancelled: "bg-slate-100 text-slate-700",
  expired: "bg-slate-100 text-slate-700",
} as const;

const reservationStatusLabels = {
  reserved: "Reserved",
  occupied: "Parked",
  awaiting_payment: "Awaiting payment",
  completed: "Completed",
  cancelled: "Cancelled",
  expired: "Expired",
} as const;

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});

const phpFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
});

export default function ReservationsPage() {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-cyan-700">
              PARKWISE
            </p>
            <h1 className="mt-2 text-2xl font-semibold text-slate-950 sm:text-3xl">
              My reservations
            </h1>
          </div>
          <Link
            className="text-sm font-semibold text-cyan-800 underline-offset-4 hover:underline"
            href="/customer"
          >
            Browse locations
          </Link>
        </header>

        <Suspense
          fallback={
            <p className="mt-8 rounded-xl bg-white p-6 text-sm text-slate-600" role="status">
              Loading reservation history...
            </p>
          }
        >
          <ReservationHistory />
        </Suspense>
      </div>
    </main>
  );
}

async function ReservationHistory() {
  await connection();
  const profile = await requireRole("customer");
  const supabase = await createClient();
  const { error: slotStatusError } = await supabase.rpc("get_public_slot_status");
  if (slotStatusError) {
    throw new Error(
      `Could not refresh parking slot statuses: ${slotStatusError.message}`,
    );
  }

  const { data: reservations, error: reservationError } = await supabase
    .from("reservations")
    .select(
      "id, slot_id, reservation_code, status, hourly_rate_php, fee_php, reserved_at, start_at, end_at, entry_at, exit_at",
    )
    .eq("customer_id", profile.user_id)
    .order("reserved_at", { ascending: false });

  if (reservationError) {
    throw new Error(
      `Could not load reservation history: ${reservationError.message}`,
    );
  }

  if (reservations.length === 0) {
    return (
      <p className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
        You don&apos;t have any reservations yet.
      </p>
    );
  }

  const slotIds = [...new Set(reservations.map((reservation) => reservation.slot_id))];
  const { data: slots, error: slotError } = await supabase
    .from("slots")
    .select("id, code, location_id")
    .in("id", slotIds);

  if (slotError) {
    throw new Error(`Could not load reservation slots: ${slotError.message}`);
  }

  const slotsById = new Map<string, SlotSummary>(
    slots.map((slot) => [slot.id, slot]),
  );
  const locationIds = [...new Set(slots.map((slot) => slot.location_id))];
  const { data: locations, error: locationError } = await supabase
    .from("locations")
    .select("id, name, address")
    .in("id", locationIds);

  if (locationError) {
    throw new Error(`Could not load reservation locations: ${locationError.message}`);
  }

  const locationsById = new Map<string, LocationSummary>(
    locations.map((location) => [location.id, location]),
  );

  return (
    <section aria-label="Reservation history" className="mt-8 space-y-4">
      {reservations.map((reservation) => {
        const slot = slotsById.get(reservation.slot_id);
        const location = slot ? locationsById.get(slot.location_id) : undefined;

        if (!slot || !location) {
          throw new Error("A reservation is missing its location or slot.");
        }

        return (
          <article
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
            key={reservation.id}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-950">
                  {location.name}
                </h2>
                <p className="mt-1 text-sm text-slate-600">{location.address}</p>
                <p className="mt-2 text-sm font-medium text-slate-800">
                  Slot {slot.code}
                </p>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${reservationStatusClasses[reservation.status]}`}
              >
                {reservationStatusLabels[reservation.status]}
              </span>
            </div>

            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-slate-500">Reservation code</dt>
                <dd className="mt-0.5 break-all font-mono font-semibold text-slate-900">
                  {reservation.reservation_code}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Reserved</dt>
                <dd className="mt-0.5 text-slate-900">
                  {dateFormatter.format(new Date(reservation.reserved_at))}
                </dd>
              </div>
              {reservation.start_at && reservation.end_at && (
                <>
                  <div>
                    <dt className="text-slate-500">Scheduled start</dt>
                    <dd className="mt-0.5 text-slate-900">
                      {dateFormatter.format(new Date(reservation.start_at))}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Scheduled end</dt>
                    <dd className="mt-0.5 text-slate-900">
                      {dateFormatter.format(new Date(reservation.end_at))}
                    </dd>
                  </div>
                </>
              )}
              <div>
                <dt className="text-slate-500">Hourly rate snapshot</dt>
                <dd className="mt-0.5 text-slate-900">
                  {phpFormatter.format(reservation.hourly_rate_php)} / hour
                </dd>
              </div>
              {reservation.entry_at && (
                <div>
                  <dt className="text-slate-500">Entry</dt>
                  <dd className="mt-0.5 text-slate-900">
                    {dateFormatter.format(new Date(reservation.entry_at))}
                  </dd>
                </div>
              )}
              {reservation.exit_at && (
                <div>
                  <dt className="text-slate-500">Exit</dt>
                  <dd className="mt-0.5 text-slate-900">
                    {dateFormatter.format(new Date(reservation.exit_at))}
                  </dd>
                </div>
              )}
              {reservation.fee_php !== null && (
                <div>
                  <dt className="text-slate-500">Parking fee</dt>
                  <dd className="mt-0.5 text-slate-900">
                    {phpFormatter.format(reservation.fee_php)}
                  </dd>
                </div>
              )}
            </dl>

            {reservation.status === "reserved" && (
              <div className="mt-5 flex flex-wrap items-center gap-5 border-t border-slate-100 pt-5">
                <div
                  aria-label={`Entry QR code for reservation ${reservation.reservation_code}`}
                  className="rounded-lg border border-slate-200 bg-white p-2"
                  role="img"
                >
                  <QRCodeSVG
                    level="M"
                    marginSize={4}
                    size={160}
                    title={`Entry QR code for slot ${slot.code}`}
                    value={reservation.reservation_code}
                  />
                </div>
                <div className="max-w-sm">
                  <p className="font-semibold text-slate-950">Entry QR code</p>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    Show this one-time code to the attendant when you arrive.
                  </p>
                  <CancelReservationForm reservationId={reservation.id} />
                </div>
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}
