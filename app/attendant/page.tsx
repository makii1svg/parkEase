import { Suspense } from "react";
import { connection } from "next/server";
import { requireRole } from "../../lib/auth";
import type { Database } from "../../lib/database.types";
import { createClient } from "../../lib/supabase/server";
import { AttendantTerminal } from "./terminal";

type ReservationStatus =
  Database["public"]["Tables"]["reservations"]["Row"]["status"];
type ReservationSummary = Pick<
  Database["public"]["Tables"]["reservations"]["Row"],
  | "id"
  | "slot_id"
  | "reservation_code"
  | "status"
  | "reserved_at"
  | "start_at"
  | "end_at"
  | "entry_at"
>;
type ActiveReservationStatus =
  "reserved" | "occupied" | "awaiting_payment";

function isActiveReservationStatus(
  status: ReservationStatus,
): status is ActiveReservationStatus {
  return (
    status === "reserved"
    || status === "occupied"
    || status === "awaiting_payment"
  );
}

function isActiveReservation(
  reservation: ReservationSummary,
): reservation is ReservationSummary & { status: ActiveReservationStatus } {
  return isActiveReservationStatus(reservation.status);
}

export default function AttendantPage() {
  return (
    <Suspense
      fallback={
        <main className="h-full bg-slate-50 px-4 py-5 sm:px-8">
          <p className="rounded-xl bg-white p-6 text-sm text-slate-600" role="status">
            Loading today&apos;s activity...
          </p>
        </main>
      }
    >
      <AttendantTodayFeature />
    </Suspense>
  );
}

async function AttendantTodayFeature() {
  await connection();
  await requireRole("attendant");
  const supabase = await createClient();
  const [
    locationsResult,
    slotsResult,
    slotStatusResult,
    reservationsResult,
  ] = await Promise.all([
    supabase
      .from("locations")
      .select("id, name")
      .eq("status", "open")
      .order("name"),
    supabase
      .from("slots")
      .select("id, location_id, code, slot_type, floor, status"),
    supabase.rpc("get_public_slot_status"),
    supabase
      .from("reservations")
      .select(
        "id, slot_id, reservation_code, status, reserved_at, start_at, end_at, entry_at",
      )
      .in("status", ["reserved", "occupied", "awaiting_payment"])
      .order("reserved_at", { ascending: false }),
  ]);

  if (locationsResult.error) {
    console.error("Could not load attendant locations:", locationsResult.error);
    return <TodayDataError />;
  }
  if (slotsResult.error) {
    console.error("Could not load attendant slots:", slotsResult.error);
    return <TodayDataError />;
  }
  if (slotStatusResult.error) {
    console.error("Could not load attendant slot availability:", slotStatusResult.error);
    return <TodayDataError />;
  }
  if (reservationsResult.error) {
    console.error("Could not load attendant reservations:", reservationsResult.error);
    return <TodayDataError />;
  }

  const availableSlotIds = new Set(
    slotStatusResult.data
      .filter((slot) => slot.status === "available")
      .map((slot) => slot.slot_id),
  );
  const locations = locationsResult.data.map((location) => ({
    id: location.id,
    name: location.name,
    slots: slotsResult.data
      .filter(
        (slot) =>
          slot.location_id === location.id
          && slot.status === "available"
          && availableSlotIds.has(slot.id),
      )
      .sort((first, second) => first.code.localeCompare(second.code))
      .map((slot) => ({
        id: slot.id,
        code: slot.code,
        slot_type: slot.slot_type,
      })),
  }));
  const locationNameById = new Map(
    locationsResult.data.map((location) => [location.id, location.name]),
  );
  const slotById = new Map(
    slotsResult.data.map((slot) => [slot.id, slot]),
  );
  const manilaDateFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const todayKey = manilaDateFormatter.format(new Date());
  const todayReservations = reservationsResult.data
    .filter(isActiveReservation)
    .filter((reservation) => {
      const relevantAt = reservation.start_at ?? reservation.reserved_at;
      return (
        manilaDateFormatter.format(new Date(relevantAt)) === todayKey
        || manilaDateFormatter.format(new Date(reservation.reserved_at))
          === todayKey
      );
    })
    .map((reservation) => {
      const slot = slotById.get(reservation.slot_id);
      return {
        id: reservation.id,
        code: reservation.reservation_code,
        status: reservation.status,
        locationName:
          slot ? locationNameById.get(slot.location_id) ?? "Unknown" : "Unknown",
        slotCode: slot?.code ?? "Unknown",
        startAt: reservation.start_at,
        endAt: reservation.end_at,
        entryAt: reservation.entry_at,
      };
    });

  return (
    <main className="h-full overflow-hidden bg-slate-50 px-4 py-5 sm:px-8">
      <section className="mx-auto flex h-full max-w-5xl flex-col">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-cyan-800">
              PARKWISE · Davao City
            </p>
            <h1 className="mt-2 text-2xl font-semibold text-slate-950 sm:text-3xl">
              Attendant workspace
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
              Process arrivals, calculate departure fees, and record payments.
              Reservation transitions are verified and saved by the database.
            </p>
          </div>
        </header>
        <AttendantTerminal
          locations={locations}
          mode="today"
          todayReservations={todayReservations}
        />
      </section>
    </main>
  );
}

function TodayDataError() {
  return (
    <main className="h-full bg-slate-50 px-4 py-5 sm:px-8">
      <p
        className="mx-auto max-w-5xl rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-950"
        role="alert"
      >
        Today&apos;s reservations and sessions could not be loaded. Refresh the page or try again later.
      </p>
    </main>
  );
}
