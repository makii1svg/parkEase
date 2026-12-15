import { Suspense } from "react";
import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";
import type { Database } from "../../../lib/database.types";
import { createClient } from "../../../lib/supabase/server";
import { VehicleCard } from "./vehicle-card";
import { VehicleForm } from "./vehicle-form";

type Vehicle = Pick<
  Database["public"]["Tables"]["vehicles"]["Row"],
  "id" | "plate" | "make" | "model" | "vehicle_type" | "qr_payload"
>;

export default function CustomerVehiclesPage() {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-5xl">
        <header>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-indigo-700">
            PARKWISE
          </p>
          <h1 className="mt-2 text-2xl font-semibold text-slate-950 sm:text-3xl">
            My vehicles
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Add your car or motorcycle and keep its vehicle QR ready.
          </p>
        </header>

        <section
          aria-labelledby="add-vehicle-heading"
          className="mt-7 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
        >
          <h2 className="text-lg font-semibold text-slate-950" id="add-vehicle-heading">
            Add a vehicle
          </h2>
          <div className="mt-4">
            <VehicleForm />
          </div>
        </section>

        <Suspense
          fallback={
            <p className="mt-7 rounded-xl bg-white p-6 text-sm text-slate-600" role="status">
              Loading your vehicles...
            </p>
          }
        >
          <CustomerVehicleList />
        </Suspense>
      </div>
    </main>
  );
}

async function CustomerVehicleList() {
  await connection();
  const profile = await requireRole("customer");
  const supabase = await createClient();
  const { data: vehicles, error } = await supabase
    .from("vehicles")
    .select("id, plate, make, model, vehicle_type, qr_payload")
    .eq("owner_id", profile.user_id)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Could not load your vehicles: ${error.message}`);
  }

  const vehicleList: Vehicle[] = vehicles;

  return (
    <section aria-label="Your active vehicles" className="mt-8 space-y-4">
      <h2 className="text-lg font-semibold text-slate-950">Your vehicles</h2>
      {vehicleList.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-7 text-center text-sm text-slate-600">
          You haven&apos;t added a vehicle yet.
        </p>
      ) : (
        vehicleList.map((vehicle) => (
          <VehicleCard key={vehicle.id} vehicle={vehicle} />
        ))
      )}
    </section>
  );
}
