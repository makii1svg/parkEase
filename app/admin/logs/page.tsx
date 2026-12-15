import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";
import { createClient } from "../../../lib/supabase/server";
import { isMissingSchemaCacheTableError } from "../../../lib/supabase/errors";
import {
  ActivityLogList,
  type ActivityContext,
} from "./activity-log-list";

export default async function AdminActivityPage() {
  await connection();
  await requireRole("admin");
  const supabase = await createClient();

  const query = supabase
    .from("activity_logs")
    .select(
      "id, actor_id, actor_name, actor_role, action, action_type, entity_type, entity_id, details, related_records, old_values, new_values, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(500);

  const { data: logs, error } = await query;
  const tableUnavailable =
    error !== null
    && isMissingSchemaCacheTableError(error, "activity_logs");

  if (error && !tableUnavailable) {
    throw new Error(`Could not load activity logs: ${error.message}`);
  }

  const activityRows = tableUnavailable ? [] : logs ?? [];

  const actorIds = [
    ...new Set(
      activityRows
        .map((log) => log.actor_id)
        .filter((actorId): actorId is string => actorId !== null),
    ),
  ];
  const { data: actors, error: actorsError } = actorIds.length
    ? await supabase
        .from("profiles")
        .select("user_id, full_name, email")
        .in("user_id", actorIds)
    : { data: [], error: null };
  if (actorsError) {
    throw new Error(`Could not load activity actors: ${actorsError.message}`);
  }

  const locationIds = [
    ...new Set(
      activityRows
        .filter((log) => log.entity_type === "location")
        .map((log) => log.entity_id)
        .filter((id): id is string => id !== null),
    ),
  ];
  const slotIds = [
    ...new Set(
      activityRows
        .filter((log) => log.entity_type === "slot")
        .map((log) => log.entity_id)
        .filter((id): id is string => id !== null),
    ),
  ];
  const paymentIds = [
    ...new Set(
      activityRows
        .filter((log) => log.entity_type === "payment")
        .map((log) => log.entity_id)
        .filter((id): id is string => id !== null),
    ),
  ];
  const reservationIds = [
    ...new Set(
      activityRows
        .filter((log) => log.entity_type === "reservation")
        .map((log) => log.entity_id)
        .filter((id): id is string => id !== null),
    ),
  ];

  const [locationsResult, slotsResult, paymentsResult, reservationsResult] =
    await Promise.all([
      locationIds.length
        ? supabase
            .from("locations")
            .select("id, code, name")
            .in("id", locationIds)
        : Promise.resolve({ data: [], error: null }),
      slotIds.length
        ? supabase
            .from("slots")
            .select("id, code, location_id")
            .in("id", slotIds)
        : Promise.resolve({ data: [], error: null }),
      paymentIds.length
        ? supabase
            .from("payments")
            .select("id, reservation_id, amount_php")
            .in("id", paymentIds)
        : Promise.resolve({ data: [], error: null }),
      reservationIds.length
        ? supabase
            .from("reservations")
            .select("id, slot_id, vehicle_id")
            .in("id", reservationIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

  if (locationsResult.error) {
    throw new Error(
      `Could not load activity locations: ${locationsResult.error.message}`,
    );
  }
  if (slotsResult.error) {
    throw new Error(
      `Could not load activity slots: ${slotsResult.error.message}`,
    );
  }
  if (paymentsResult.error) {
    throw new Error(
      `Could not load activity payments: ${paymentsResult.error.message}`,
    );
  }
  if (reservationsResult.error) {
    throw new Error(
      `Could not load activity reservations: ${reservationsResult.error.message}`,
    );
  }

  const paymentReservationIds = [
    ...new Set(
      paymentsResult.data.map((payment) => payment.reservation_id),
    ),
  ];
  const allReservationIds = [
    ...new Set([
      ...reservationIds,
      ...paymentReservationIds,
    ]),
  ];
  const { data: allReservations, error: allReservationsError } =
    allReservationIds.length
      ? await supabase
          .from("reservations")
          .select("id, slot_id, vehicle_id")
          .in("id", allReservationIds)
      : { data: [], error: null };
  if (allReservationsError) {
    throw new Error(
      `Could not load activity reservation details: ${allReservationsError.message}`,
    );
  }

  const allSlotIds = [
    ...new Set([
      ...slotIds,
      ...allReservations.map((reservation) => reservation.slot_id),
    ]),
  ];
  const { data: allSlots, error: allSlotsError } = allSlotIds.length
    ? await supabase
        .from("slots")
        .select("id, code, location_id")
        .in("id", allSlotIds)
    : { data: [], error: null };
  if (allSlotsError) {
    throw new Error(
      `Could not load activity slot details: ${allSlotsError.message}`,
    );
  }

  const allLocationIds = [
    ...new Set([
      ...locationIds,
      ...allSlots.map((slot) => slot.location_id),
    ]),
  ];
  const { data: allLocations, error: allLocationsError } =
    allLocationIds.length
      ? await supabase
          .from("locations")
          .select("id, code, name")
          .in("id", allLocationIds)
      : { data: [], error: null };
  if (allLocationsError) {
    throw new Error(
      `Could not load activity location details: ${allLocationsError.message}`,
    );
  }

  const vehicleIds = [
    ...new Set(
      allReservations
        .map((reservation) => reservation.vehicle_id)
        .filter((id): id is string => id !== null),
    ),
  ];
  const { data: vehicles, error: vehiclesError } = vehicleIds.length
    ? await supabase
        .from("vehicles")
        .select("id, plate")
        .in("id", vehicleIds)
    : { data: [], error: null };
  if (vehiclesError) {
    throw new Error(
      `Could not load activity vehicle details: ${vehiclesError.message}`,
    );
  }

  const locationById = new Map(
    allLocations.map((location) => [location.id, location]),
  );
  const slotById = new Map(allSlots.map((slot) => [slot.id, slot]));
  const vehicleById = new Map(
    vehicles.map((vehicle) => [vehicle.id, vehicle]),
  );
  const reservationById = new Map(
    allReservations.map((reservation) => [reservation.id, reservation]),
  );
  const contextByEntityId: Record<string, ActivityContext> = {};

  for (const location of allLocations) {
    contextByEntityId[location.id] = {
      locationName: location.name,
      locationCode: location.code,
    };
  }

  for (const slot of allSlots) {
    const location = locationById.get(slot.location_id);
    contextByEntityId[slot.id] = {
      slotCode: slot.code,
      locationName: location?.name,
      locationCode: location?.code,
    };
  }

  for (const payment of paymentsResult.data) {
    const reservation = reservationById.get(payment.reservation_id);
    const slot = reservation
      ? slotById.get(reservation.slot_id)
      : undefined;
    const location = slot
      ? locationById.get(slot.location_id)
      : undefined;
    const vehicle = reservation?.vehicle_id
      ? vehicleById.get(reservation.vehicle_id)
      : undefined;
    contextByEntityId[payment.id] = {
      amountPhp: payment.amount_php,
      slotCode: slot?.code,
      locationName: location?.name,
      locationCode: location?.code,
      plate: vehicle?.plate,
    };
  }

  for (const reservation of allReservations) {
    const slot = slotById.get(reservation.slot_id);
    const location = slot
      ? locationById.get(slot.location_id)
      : undefined;
    const vehicle = reservation.vehicle_id
      ? vehicleById.get(reservation.vehicle_id)
      : undefined;
    contextByEntityId[reservation.id] = {
      slotCode: slot?.code,
      locationName: location?.name,
      locationCode: location?.code,
      plate: vehicle?.plate,
    };
  }
  return (
    <main className="h-full overflow-hidden bg-slate-50 px-4 py-5 sm:px-8">
      <div className="mx-auto flex h-full max-w-6xl flex-col">
        <header>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-700">PARKWISE · Administration</p>
          <h1 className="mt-2 text-2xl font-semibold text-slate-950 sm:text-3xl">Activity logs</h1>
          <p className="mt-1 text-sm text-slate-600">Admin actions with actor, entity, details, and time.</p>
        </header>

        {tableUnavailable ? (
          <p className="mt-6 rounded-2xl border border-rose-200 bg-white p-8 text-sm text-rose-800">
            Activity logs are unavailable because the database schema cache has
            not loaded <code>public.activity_logs</code>. Apply the Phase 5
            migration, then run the schema-cache reload migration.
          </p>
        ) : (
          <ActivityLogList
            actors={actors}
            contextByEntityId={contextByEntityId}
            logs={activityRows}
          />
        )}
      </div>
    </main>
  );
}
