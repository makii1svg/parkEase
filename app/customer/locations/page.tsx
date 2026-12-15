import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";
import { createClient } from "../../../lib/supabase/server";
import { ReserveSlotForm } from "../reserve-slot-form";

const slotStatusClasses = {
  available: "border-emerald-200 bg-emerald-50 text-emerald-900",
  reserved: "border-amber-200 bg-amber-50 text-amber-900",
  occupied: "border-rose-200 bg-rose-50 text-rose-900",
  maintenance: "border-slate-300 bg-slate-100 text-slate-700",
} as const;

const slotStatusLabels = {
  available: "Available",
  reserved: "Reserved",
  occupied: "Occupied",
  maintenance: "Maintenance",
} as const;

export default function CustomerLocationsPage() {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-cyan-700">
              PARKWISE
            </p>
            <h1 className="mt-2 text-2xl font-semibold text-slate-950 sm:text-3xl">
              Parking in Davao City
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Browse open locations and check each slot&apos;s current status.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              className="text-sm font-semibold text-cyan-800 underline-offset-4 hover:underline"
              href="/customer/reservations"
            >
              My reservations
            </Link>
          </div>
        </header>

        <Suspense
          fallback={
            <p className="mt-8 rounded-xl bg-white p-6 text-sm text-slate-600" role="status">
              Loading locations and slot availability...
            </p>
          }
        >
          <OpenLocations />
        </Suspense>
      </div>
    </main>
  );
}

async function OpenLocations() {
  await connection();
  const profile = await requireRole("customer");
  const supabase = await createClient();
  const [
    locationsResult,
    slotStatusResult,
    ratesResult,
    slotsResult,
    vehiclesResult,
  ] = await Promise.all([
    supabase.from("locations").select("*").eq("status", "open").order("name"),
    supabase.rpc("get_public_slot_status"),
    supabase
      .from("location_vehicle_rates")
      .select("location_id, vehicle_type, rate_php"),
    supabase
      .from("slots")
      .select("id, location_id, slot_type, floor"),
    supabase
      .from("vehicles")
      .select("id, plate, vehicle_type")
      .eq("owner_id", profile.user_id)
      .is("deleted_at", null)
      .order("plate"),
  ]);

  if (locationsResult.error) {
    throw new Error(`Could not load open locations: ${locationsResult.error.message}`);
  }

  if (slotStatusResult.error) {
    throw new Error(`Could not load slot availability: ${slotStatusResult.error.message}`);
  }

  if (ratesResult.error) {
    throw new Error(`Could not load vehicle rates: ${ratesResult.error.message}`);
  }

  if (slotsResult.error) {
    throw new Error(`Could not load slot types: ${slotsResult.error.message}`);
  }

  if (vehiclesResult.error) {
    throw new Error(`Could not load your vehicles: ${vehiclesResult.error.message}`);
  }

  const slotTypeById = new Map(
    slotsResult.data.map((slot) => [slot.id, slot.slot_type]),
  );

  const rateByLocationAndType = new Map(
    ratesResult.data.map((rate) => [
      `${rate.location_id}:${rate.vehicle_type}`,
      rate.rate_php,
    ]),
  );

  const openLocationIds = new Set(
    locationsResult.data.map((location) => location.id),
  );
  const slotsByLocation = new Map<
    string,
    typeof slotStatusResult.data
  >();

  for (const slot of slotStatusResult.data) {
    if (!openLocationIds.has(slot.location_id)) {
      continue;
    }

    const currentSlots = slotsByLocation.get(slot.location_id) ?? [];
    currentSlots.push(slot);
    slotsByLocation.set(slot.location_id, currentSlots);
  }

  if (locationsResult.data.length === 0) {
    return (
      <p className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
        No parking locations are open right now. Please check again later.
      </p>
    );
  }

  return (
    <section
      aria-label="Open parking locations"
      className="mt-8 grid scroll-mt-20 gap-5"
      id="open-locations"
    >
      {locationsResult.data.map((location) => {
        const photoUrl = location.photo_path
          ? supabase.storage
              .from("parking-lots")
              .getPublicUrl(location.photo_path).data.publicUrl
          : null;
        const slots = slotsByLocation.get(location.id) ?? [];
        const carRate =
          rateByLocationAndType.get(`${location.id}:car`) ??
          location.hourly_rate_php;
        const motorcycleRate =
          rateByLocationAndType.get(`${location.id}:motorcycle`) ?? null;
        const availableCount = slots.filter(
          (slot) => slot.status === "available",
        ).length;

        return (
          <article
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
            key={location.id}
          >
            {photoUrl ? (
              <Image
                alt={`${location.name} parking lot`}
                className="h-44 w-full object-cover sm:h-56"
                height={224}
                src={photoUrl}
                unoptimized
                width={1200}
              />
            ) : (
              <div
                aria-label="Parking lot photo not uploaded"
                className="flex h-44 items-center justify-center bg-slate-100 text-sm font-medium text-slate-500 sm:h-56"
                role="img"
              >
                Parking lot photo coming soon
              </div>
            )}

            <div className="p-4 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold text-slate-950">
                    {location.name}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    {location.address}
                  </p>
                  <p className="mt-2 text-sm text-slate-500">
                    {location.parking_type} · {location.operating_hours}
                  </p>
                </div>
                <div className="rounded-xl bg-indigo-50 px-3 py-2 text-sm text-indigo-950">
                  <p className="font-semibold">
                    Car: PHP {carRate.toFixed(2)} / hour
                  </p>
                  <p className="mt-1">
                    Motorcycle:{" "}
                    {motorcycleRate === null
                      ? "Rate not configured"
                      : `PHP ${motorcycleRate.toFixed(2)} / hour`}
                  </p>
                  <p className="mt-1 text-xs text-indigo-800">
                    PWD spaces use the Car rate. Motorcycles and cars must use
                    their matching slot types for scheduled reservations.
                  </p>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-900">Slot status</h3>
                <p className="text-sm font-medium text-slate-600">
                  {availableCount} of {slots.length} available
                </p>
              </div>

              {slots.length === 0 ? (
                <p className="mt-3 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
                  Slot availability is not available right now.
                </p>
              ) : (
                <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
                  {slots.map((slot) => (
                    <li
                      aria-label={`${slot.slot_code}: ${slotStatusLabels[slot.status]}`}
                      className={`rounded-lg border p-3 ${slotStatusClasses[slot.status]}`}
                      key={slot.slot_id}
                    >
                      <span className="block text-sm font-semibold">
                        {slot.slot_code}
                      </span>
                      <span className="mt-0.5 block text-xs">
                        {slotStatusLabels[slot.status]}
                      </span>
                      <ReserveSlotForm
                        slotCode={slot.slot_code}
                        slotId={slot.slot_id}
                        status={slot.status}
                        slotType={slotTypeById.get(slot.slot_id) ?? "regular"}
                        vehicles={vehiclesResult.data}
                        operatingStart={location.operating_start_time}
                        operatingEnd={location.operating_end_time}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </article>
        );
      })}
    </section>
  );
}
