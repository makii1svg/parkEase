import { Suspense } from "react";
import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";
import { createClient } from "../../../lib/supabase/server";
import { AttendantTerminal } from "../terminal";

export default async function AttendantCheckInPage() {
  return (
    <main className="h-full overflow-hidden bg-slate-50 px-4 py-5 sm:px-8">
      <section className="mx-auto h-full max-w-5xl">
        <Suspense
          fallback={
            <p className="rounded-xl bg-white p-6 text-sm text-slate-600" role="status">
              Loading available slots...
            </p>
          }
        >
          <CheckInFeature />
        </Suspense>
      </section>
    </main>
  );
}

async function CheckInFeature() {
  await connection();
  await requireRole("attendant");
  const supabase = await createClient();
  const [locationsResult, slotsResult, slotStatusResult] = await Promise.all([
    supabase
      .from("locations")
      .select("id, name")
      .eq("status", "open")
      .order("name"),
    supabase
      .from("slots")
      .select("id, location_id, code, slot_type, status"),
    supabase.rpc("get_public_slot_status"),
  ]);

  if (locationsResult.error) {
    console.error("Could not load attendant locations:", locationsResult.error);
    return <DataError />;
  }
  if (slotsResult.error) {
    console.error("Could not load attendant slots:", slotsResult.error);
    return <DataError />;
  }
  if (slotStatusResult.error) {
    console.error("Could not load attendant slot availability:", slotStatusResult.error);
    return <DataError />;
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

  return (
    <AttendantTerminal
      locations={locations}
      mode="check-in"
      todayReservations={[]}
    />
  );
}

function DataError() {
  return (
    <p
      className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-950"
      role="alert"
    >
      Check-in information could not be loaded. Refresh the page or try again later.
    </p>
  );
}
