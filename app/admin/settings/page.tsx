import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";
import { createClient } from "../../../lib/supabase/server";
import { SettingsForm } from "./settings-form";

export default async function AdminSettingsPage() {
  await connection();
  await requireRole("admin");

  const supabase = await createClient();
  const { data: settings, error } = await supabase
    .from("parking_settings")
    .select("*")
    .eq("id", true)
    .maybeSingle();

  if (error) {
    throw new Error(`Could not load parking settings: ${error.message}`);
  }
  if (!settings) {
    throw new Error("Parking settings are missing. Apply the Phase 2 migration.");
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-4xl">
        <header className="mb-7">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-700">
            PARKWISE · Administration
          </p>
          <h1 className="mt-2 text-2xl font-semibold text-slate-950 sm:text-3xl">
            Reservation settings
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Values you have not decided remain unconfigured; operating hours
            are set separately for each location.
          </p>
        </header>
        <SettingsForm settings={settings} />
      </div>
    </main>
  );
}
