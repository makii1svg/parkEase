import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";
import { createClient } from "../../../lib/supabase/server";
import { LocationForm } from "../location-form";

export default async function AdminLocationsPage() {
  await connection();
  await requireRole("admin");
  const supabase = await createClient();
  const { data: locations, error } = await supabase
    .from("locations")
    .select("*")
    .order("name");

  if (error) {
    throw new Error(`Could not load locations: ${error.message}`);
  }

  return (
    <main className="h-full overflow-hidden bg-slate-50 px-4 py-5 sm:px-8">
      <div className="mx-auto flex h-full max-w-6xl flex-col">
        <header>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-700">
            PARKWISE · Administration
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-950 sm:text-3xl">
            Locations
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Add and edit Davao City parking locations and photos.
          </p>
        </header>

        <div className="mt-5 min-h-0 flex-1 overflow-y-auto pr-1">
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <h2 className="text-lg font-semibold text-slate-950">Add a location</h2>
            <p className="mt-1 text-sm text-slate-600">
              Each new location receives 20 slots.
            </p>
            <div className="mt-5">
              <LocationForm location={null} photoUrl={null} />
            </div>
          </section>

          <section className="mt-6">
            <h2 className="text-lg font-semibold text-slate-950">
              Existing locations
            </h2>
            {locations.length === 0 ? (
              <p className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">
                No locations yet.
              </p>
            ) : (
              <div className="mt-4 grid gap-4 xl:grid-cols-2">
                {locations.map((location) => {
                  const photoUrl = location.photo_path
                    ? supabase.storage
                        .from("parking-lots")
                        .getPublicUrl(location.photo_path).data.publicUrl
                    : null;
                  return (
                    <article
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                      key={location.id}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="font-semibold text-slate-950">
                            {location.name}
                          </h3>
                          <p className="mt-1 text-sm text-slate-600">
                            {location.code} · {location.address}
                          </p>
                        </div>
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700">
                          {location.status}
                        </span>
                      </div>
                      <details className="mt-4">
                        <summary className="cursor-pointer text-sm font-semibold text-blue-700">
                          Edit location
                        </summary>
                        <div className="mt-4">
                          <LocationForm
                            location={location}
                            photoUrl={photoUrl}
                          />
                        </div>
                      </details>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
