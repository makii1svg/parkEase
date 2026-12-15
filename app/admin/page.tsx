import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { requireRole } from "../../lib/auth";
import { createClient } from "../../lib/supabase/server";
import { isMissingSchemaCacheTableError } from "../../lib/supabase/errors";
import { AdminAnalytics } from "./analytics-section";

export default async function AdminPage() {
  await connection();
  await requireRole("admin");
  const supabase = await createClient();
  const [locationsResult, slotStatusResult, activityResult] = await Promise.all([
    supabase.from("locations").select("*").order("name"),
    supabase.rpc("get_public_slot_status"),
    supabase
      .from("activity_logs")
      .select("id, actor_id, action, entity_type, created_at")
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  if (locationsResult.error) {
    throw new Error(`Could not load locations: ${locationsResult.error.message}`);
  }
  if (slotStatusResult.error) {
    throw new Error(`Could not load slot status: ${slotStatusResult.error.message}`);
  }

  const activityTableUnavailable =
    activityResult.error !== null
    && isMissingSchemaCacheTableError(activityResult.error, "activity_logs");
  if (activityResult.error && !activityTableUnavailable) {
    throw new Error(
      `Could not load recent activity: ${activityResult.error.message}`,
    );
  }

  const activityRows = activityTableUnavailable
    ? []
    : activityResult.data ?? [];
  const actorIds = [
    ...new Set(
      activityRows
        .map((activity) => activity.actor_id)
        .filter((actorId): actorId is string => actorId !== null),
    ),
  ];
  const { data: actors, error: actorsError } = await supabase
    .from("profiles")
    .select("user_id, full_name")
    .in("user_id", actorIds);
  if (actorsError) {
    throw new Error(`Could not load activity actors: ${actorsError.message}`);
  }
  const actorById = new Map(
    actors.map((actor) => [actor.user_id, actor.full_name]),
  );
  const dateFormatter = new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Manila",
  });

  return (
    <main className="h-full overflow-hidden bg-slate-50 px-4 py-5 sm:px-8">
      <div className="mx-auto flex h-full max-w-6xl flex-col">
        <header>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-700">
            PARKWISE · Control room
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-950 sm:text-3xl">
            Dashboard
          </h1>
        </header>

        <div className="mt-4 min-h-0 flex-1 overflow-y-auto pr-1">
          <Suspense
            fallback={
              <p className="rounded-xl bg-white p-6 text-sm text-slate-600" role="status">
                Loading analytics...
              </p>
            }
          >
            <AdminAnalytics
              locations={locationsResult.data}
              slotStatuses={slotStatusResult.data}
            />
          </Suspense>

          <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <h2 className="font-semibold text-slate-950">Recent activity</h2>
              <Link
                className="text-sm font-semibold text-blue-700 hover:underline"
                href="/admin/logs"
              >
                View all
              </Link>
            </div>
            {activityTableUnavailable ? (
              <p className="p-4 text-sm text-rose-800">
                Activity logs are unavailable. Apply the Phase 5 migration and
                schema-cache reload.
              </p>
            ) : activityRows.length === 0 ? (
              <p className="p-4 text-sm text-slate-600">
                No admin activity has been recorded yet.
              </p>
            ) : (
              <div className="max-h-72 overflow-auto">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Action</th>
                      <th className="px-4 py-3">Actor</th>
                      <th className="px-4 py-3">Entity</th>
                      <th className="px-4 py-3">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activityRows.map((activity) => (
                      <tr key={activity.id}>
                        <td className="px-4 py-3 font-medium text-slate-950">
                          {activity.action}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {activity.actor_id
                            ? actorById.get(activity.actor_id) ?? "Unknown"
                            : "System"}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {activity.entity_type}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {dateFormatter.format(new Date(activity.created_at))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
