import Link from "next/link";
import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";
import { createClient } from "../../../lib/supabase/server";

export default async function AdminVehiclesPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; state?: string }>;
}) {
  await connection();
  await requireRole("admin");
  const params = await searchParams;
  const supabase = await createClient();
  const vehicleType =
    params.type === "car" || params.type === "motorcycle"
    ? params.type
    : undefined;
  const state = ["active", "removed"].includes(params.state ?? "")
    ? params.state
    : undefined;

  let query = supabase
    .from("vehicles")
    .select(
      "id, owner_id, plate, make, model, vehicle_type, deleted_at, created_at",
    )
    .order("plate");

  if (vehicleType) {
    query = query.eq("vehicle_type", vehicleType);
  }
  if (state === "active") {
    query = query.is("deleted_at", null);
  } else if (state === "removed") {
    query = query.not("deleted_at", "is", null);
  }

  const { data: vehicles, error } = await query;
  if (error) {
    throw new Error(`Could not load vehicles: ${error.message}`);
  }

  const ownerIds = [...new Set(vehicles.map((vehicle) => vehicle.owner_id))];
  const { data: owners, error: ownersError } = await supabase
    .from("profiles")
    .select("user_id, full_name, email")
    .in("user_id", ownerIds);
  if (ownersError) {
    throw new Error(`Could not load vehicle owners: ${ownersError.message}`);
  }

  const ownerById = new Map(
    owners.map((owner) => [owner.user_id, owner]),
  );

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <header>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-700">PARKWISE · Administration</p>
          <h1 className="mt-2 text-2xl font-semibold text-slate-950 sm:text-3xl">Vehicles</h1>
          <p className="mt-1 text-sm text-slate-600">All registered vehicles and their owners, including removed vehicles.</p>
        </header>
        <form className="mt-6 flex flex-wrap gap-3 rounded-2xl border border-slate-200 bg-white p-4" method="get">
          <label className="text-xs font-semibold text-slate-700">
            Vehicle type
            <select className="mt-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm" defaultValue={vehicleType ?? ""} name="type">
              <option value="">All types</option>
              <option value="car">Car</option>
              <option value="motorcycle">Motorcycle</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-700">
            State
            <select className="mt-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm" defaultValue={state ?? ""} name="state">
              <option value="">All vehicles</option>
              <option value="active">Active</option>
              <option value="removed">Removed</option>
            </select>
          </label>
          <button className="mt-5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white" type="submit">Filter</button>
          <Link className="mt-5 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700" href="/admin/vehicles">Clear</Link>
        </form>

        {vehicles.length === 0 ? (
          <p className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">No vehicles match these filters.</p>
        ) : (
          <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="px-4 py-3">Plate</th><th className="px-4 py-3">Vehicle</th><th className="px-4 py-3">Owner</th><th className="px-4 py-3">State</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {vehicles.map((vehicle) => {
                    const owner = ownerById.get(vehicle.owner_id);
                    return (
                      <tr key={vehicle.id}>
                        <td className="px-4 py-3 font-mono font-semibold text-slate-950">{vehicle.plate}</td>
                        <td className="px-4 py-3 text-slate-700">{vehicle.vehicle_type === "car" ? "Car" : "Motorcycle"}{vehicle.make || vehicle.model ? ` · ${[vehicle.make, vehicle.model].filter(Boolean).join(" ")}` : ""}</td>
                        <td className="px-4 py-3 text-slate-700">{owner?.full_name ?? "Unknown"}<span className="block text-xs text-slate-500">{owner?.email ?? ""}</span></td>
                        <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${vehicle.deleted_at ? "bg-slate-100 text-slate-700" : "bg-emerald-50 text-emerald-800"}`}>{vehicle.deleted_at ? "Removed" : "Active"}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
