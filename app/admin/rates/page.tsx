import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";
import { createClient } from "../../../lib/supabase/server";
import { RateForm } from "./rate-form";

export default async function AdminRatesPage() {
  await connection();
  await requireRole("admin");

  const supabase = await createClient();
  const [locationsResult, ratesResult] = await Promise.all([
    supabase
      .from("locations")
      .select("id, code, name, hourly_rate_php")
      .order("name"),
    supabase
      .from("location_vehicle_rates")
      .select("location_id, vehicle_type, rate_php"),
  ]);

  if (locationsResult.error) {
    throw new Error(`Could not load locations for rates: ${locationsResult.error.message}`);
  }
  if (ratesResult.error) {
    throw new Error(`Could not load vehicle rates: ${ratesResult.error.message}`);
  }

  const rateByLocationAndType = new Map(
    ratesResult.data.map((rate) => [
      `${rate.location_id}:${rate.vehicle_type}`,
      rate.rate_php,
    ]),
  );

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <header>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-700">
            PARKWISE · Administration
          </p>
          <h1 className="mt-2 text-2xl font-semibold text-slate-950 sm:text-3xl">
            Vehicle rates
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Rates are hourly and set per location. PWD slots use the Car rate.
          </p>
        </header>

        {locationsResult.data.length === 0 ? (
          <p className="mt-7 rounded-2xl border border-dashed border-slate-300 bg-white p-7 text-center text-sm text-slate-600">
            Add a location before configuring its vehicle rates.
          </p>
        ) : (
          <div className="mt-7 space-y-4">
            {locationsResult.data.map((location) => (
              <section
                aria-labelledby={`rates-${location.id}`}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
                key={location.id}
              >
                <h2
                  className="text-lg font-semibold text-slate-950"
                  id={`rates-${location.id}`}
                >
                  {location.name}
                </h2>
                <p className="mt-1 text-sm text-slate-500">{location.code}</p>
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <RateForm
                    locationId={location.id}
                    ratePhp={
                      rateByLocationAndType.get(`${location.id}:car`) ??
                      location.hourly_rate_php
                    }
                    vehicleType="car"
                  />
                  <RateForm
                    locationId={location.id}
                    ratePhp={
                      rateByLocationAndType.get(`${location.id}:motorcycle`) ??
                      null
                    }
                    vehicleType="motorcycle"
                  />
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
