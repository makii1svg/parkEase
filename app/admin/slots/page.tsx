import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";
import { createClient } from "../../../lib/supabase/server";
import { SlotStatusForm } from "../slot-status-form";

const statusClasses = {
  available: "border-emerald-200 bg-emerald-50 text-emerald-900",
  reserved: "border-amber-200 bg-amber-50 text-amber-900",
  occupied: "border-rose-200 bg-rose-50 text-rose-900",
  maintenance: "border-slate-300 bg-slate-100 text-slate-700",
} as const;

const statusLabels = {
  available: "Available",
  reserved: "Reserved",
  occupied: "Occupied",
  maintenance: "Maintenance",
} as const;

export default async function AdminSlotsPage() {
  await connection();
  await requireRole("admin");
  const supabase = await createClient();
  const [locationsResult, slotStatusResult] = await Promise.all([
    supabase.from("locations").select("id, code, name").order("name"),
    supabase.rpc("get_public_slot_status"),
  ]);

  if (locationsResult.error) {
    throw new Error(`Could not load locations: ${locationsResult.error.message}`);
  }
  if (slotStatusResult.error) {
    throw new Error(`Could not load slots: ${slotStatusResult.error.message}`);
  }

  const slotsByLocation = new Map<
    string,
    typeof slotStatusResult.data
  >();
  for (const slot of slotStatusResult.data) {
    const current = slotsByLocation.get(slot.location_id) ?? [];
    current.push(slot);
    slotsByLocation.set(slot.location_id, current);
  }

  return (
    <main className="h-full overflow-hidden bg-slate-50 px-4 py-5 sm:px-8">
      <div className="mx-auto flex h-full max-w-6xl flex-col">
        <header>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-700">
            PARKWISE · Administration
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-950 sm:text-3xl">
            Slots
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Set available slots to maintenance only when they have no active
            reservation.
          </p>
        </header>

        <div className="mt-5 min-h-0 flex-1 overflow-y-auto pr-1">
          {locationsResult.data.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">
              No locations yet.
            </p>
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              {locationsResult.data.map((location) => {
                const slots = slotsByLocation.get(location.id) ?? [];
                return (
                  <section
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                    key={location.id}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="font-semibold text-slate-950">
                          {location.name}
                        </h2>
                        <p className="mt-1 text-xs text-slate-500">
                          {location.code}
                        </p>
                      </div>
                      <span className="text-xs text-slate-500">
                        {slots.length} slots
                      </span>
                    </div>
                    {slots.length === 0 ? (
                      <p className="mt-4 text-sm text-slate-600">
                        No slots configured.
                      </p>
                    ) : (
                      <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {slots.map((slot) => (
                          <li
                            className={`rounded-lg border p-3 ${statusClasses[slot.status]}`}
                            key={slot.slot_id}
                          >
                            <span className="block text-sm font-semibold">
                              {slot.slot_code}
                            </span>
                            <span className="mt-1 block text-xs">
                              {statusLabels[slot.status]}
                            </span>
                            <SlotStatusForm
                              slotId={slot.slot_id}
                              status={slot.status}
                            />
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
