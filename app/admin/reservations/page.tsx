import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";
import type { Database } from "../../../lib/database.types";
import { createClient } from "../../../lib/supabase/server";
import { CancelReservationForm } from "../cancel-reservation-form";
import { ReservationFilters } from "./reservation-filters";

type ReservationStatus =
  Database["public"]["Tables"]["reservations"]["Row"]["status"];
type VehicleType = Database["public"]["Tables"]["vehicles"]["Row"]["vehicle_type"];
type SlotType = Database["public"]["Tables"]["slots"]["Row"]["slot_type"];
type DateFilter =
  | "all"
  | "today"
  | "yesterday"
  | "last7days"
  | "thismonth"
  | "specific";

const reservationStatuses: ReservationStatus[] = [
  "reserved",
  "occupied",
  "awaiting_payment",
  "completed",
  "cancelled",
  "expired",
];

const statusLabels: Record<ReservationStatus, string> = {
  reserved: "Reserved",
  occupied: "Occupied",
  awaiting_payment: "Awaiting payment",
  completed: "Completed",
  cancelled: "Cancelled",
  expired: "Expired",
};

const vehicleTypes: VehicleType[] = ["car", "motorcycle"];
const slotTypes: SlotType[] = ["regular", "motorcycle", "pwd"];

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});

function isReservationStatus(value: string): value is ReservationStatus {
  return reservationStatuses.includes(value as ReservationStatus);
}

function isVehicleType(value: string): value is VehicleType {
  return vehicleTypes.includes(value as VehicleType);
}

function isSlotType(value: string): value is SlotType {
  return slotTypes.includes(value as SlotType);
}

function isDateFilter(value: string): value is DateFilter {
  return [
    "all",
    "today",
    "yesterday",
    "last7days",
    "thismonth",
    "specific",
  ].includes(value);
}

function getSingleParam(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function getManilaDateKey(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function shiftDateKey(value: string, days: number): string {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10);
}

function manilaDate(value: string): string {
  return new Date(`${value}T00:00:00+08:00`).toISOString();
}

function isValidManilaDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00+08:00`);
  return !Number.isNaN(date.getTime()) && getManilaDateKey(date) === value;
}

function getDateRange(
  filter: DateFilter,
  now: Date,
  specificDate?: string,
): { start: string; end: string } | null {
  if (filter === "all") {
    return null;
  }

  if (filter === "specific") {
    if (!specificDate || !isValidManilaDateKey(specificDate)) {
      return null;
    }

    return {
      start: manilaDate(specificDate),
      end: manilaDate(shiftDateKey(specificDate, 1)),
    };
  }

  const today = getManilaDateKey(now);
  let startDate: string;
  let endDate: string;

  switch (filter) {
    case "today":
      startDate = today;
      endDate = shiftDateKey(today, 1);
      break;
    case "yesterday":
      startDate = shiftDateKey(today, -1);
      endDate = today;
      break;
    case "last7days":
      startDate = shiftDateKey(today, -6);
      endDate = shiftDateKey(today, 1);
      break;
    case "thismonth":
      startDate = `${today.slice(0, 7)}-01`;
      endDate = `${shiftDateKey(startDate, 32).slice(0, 7)}-01`;
      break;
  }

  return { start: manilaDate(startDate), end: manilaDate(endDate) };
}

export default async function AdminReservationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  await requireRole("admin");
  const params = await searchParams;
  const supabase = await createClient();

  const statusParam = getSingleParam(params.status);
  const status = statusParam && isReservationStatus(statusParam)
    ? statusParam
    : undefined;
  const locationParam = getSingleParam(params.location);
  const dateParam = getSingleParam(params.date);
  const specificDateParam = getSingleParam(params.specificDate);
  const vehicleTypeParam = getSingleParam(params.vehicleType);
  const slotTypeParam = getSingleParam(params.slotType);

  const dateFilter =
    dateParam && isDateFilter(dateParam) ? dateParam : "all";
  const specificDate =
    dateFilter === "specific"
    && specificDateParam
    && isValidManilaDateKey(specificDateParam)
      ? specificDateParam
      : "";
  const vehicleType =
    vehicleTypeParam && isVehicleType(vehicleTypeParam)
      ? vehicleTypeParam
      : undefined;
  const slotType =
    slotTypeParam && isSlotType(slotTypeParam) ? slotTypeParam : undefined;

  const locationsResult = await supabase
    .from("locations")
    .select("id, name")
    .order("name");
  if (locationsResult.error) {
    throw new Error(`Could not load locations: ${locationsResult.error.message}`);
  }

  const locationId =
    locationParam
    && locationsResult.data.some((location) => location.id === locationParam)
      ? locationParam
      : undefined;
  const dateRange = getDateRange(dateFilter, new Date(), specificDate);

  const [matchingSlotsResult, matchingVehiclesResult] = await Promise.all([
    locationId || slotType
      ? (() => {
          let query = supabase.from("slots").select("id");
          if (locationId) {
            query = query.eq("location_id", locationId);
          }
          if (slotType) {
            query = query.eq("slot_type", slotType);
          }
          return query;
        })()
      : Promise.resolve(null),
    vehicleType
      ? supabase.from("vehicles").select("id").eq("vehicle_type", vehicleType)
      : Promise.resolve(null),
  ]);

  if (matchingSlotsResult?.error) {
    throw new Error(`Could not load matching slots: ${matchingSlotsResult.error.message}`);
  }
  if (matchingVehiclesResult?.error) {
    throw new Error(`Could not load matching vehicles: ${matchingVehiclesResult.error.message}`);
  }

  const matchingSlotIds = matchingSlotsResult?.data.map((slot) => slot.id);
  const matchingVehicleIds = matchingVehiclesResult?.data.map((vehicle) => vehicle.id);
  const noMatchingSlots = Boolean(matchingSlotIds && matchingSlotIds.length === 0);
  const noMatchingVehicles = Boolean(
    matchingVehicleIds && matchingVehicleIds.length === 0,
  );

  type ReservationListRow = Pick<
    Database["public"]["Tables"]["reservations"]["Row"],
    | "id"
    | "customer_id"
    | "slot_id"
    | "reservation_code"
    | "status"
    | "reserved_at"
    | "start_at"
    | "end_at"
    | "entry_at"
    | "exit_at"
    | "fee_php"
    | "cancellation_reason"
  >;

  let reservations: ReservationListRow[] = [];
  if (!noMatchingSlots && !noMatchingVehicles) {
    let reservationsQuery = supabase
      .from("reservations")
      .select(
        "id, customer_id, slot_id, reservation_code, status, reserved_at, start_at, end_at, entry_at, exit_at, fee_php, cancellation_reason",
      )
      .order("reserved_at", { ascending: false });

    if (status) {
      reservationsQuery = reservationsQuery.eq("status", status);
    }
    if (matchingSlotIds) {
      reservationsQuery = reservationsQuery.in("slot_id", matchingSlotIds);
    }
    if (matchingVehicleIds) {
      reservationsQuery = reservationsQuery.in("vehicle_id", matchingVehicleIds);
    }
    if (dateRange) {
      reservationsQuery = reservationsQuery
        .gte("start_at", dateRange.start)
        .lt("start_at", dateRange.end);
    }

    const reservationsResult = await reservationsQuery;
    if (reservationsResult.error) {
      throw new Error(
        `Could not load reservations: ${reservationsResult.error.message}`,
      );
    }
    reservations = reservationsResult.data;
  }

  const customerIds = [
    ...new Set(reservations.map((row) => row.customer_id)),
  ];
  const slotIdsForRows = [
    ...new Set(reservations.map((row) => row.slot_id)),
  ];
  const [profilesResult, slotsResult] = await Promise.all([
    customerIds.length
      ? supabase
          .from("profiles")
          .select("user_id, full_name, email")
          .in("user_id", customerIds)
      : Promise.resolve({ data: [], error: null }),
    slotIdsForRows.length
      ? supabase
          .from("slots")
          .select("id, code, location_id")
          .in("id", slotIdsForRows)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (profilesResult.error) {
    throw new Error(`Could not load customers: ${profilesResult.error.message}`);
  }
  if (slotsResult.error) {
    throw new Error(`Could not load slots: ${slotsResult.error.message}`);
  }

  const profileById = new Map(
    profilesResult.data.map((profile) => [profile.user_id, profile]),
  );
  const slotById = new Map(
    slotsResult.data.map((slot) => [slot.id, slot]),
  );
  const locationById = new Map(
    locationsResult.data.map((location) => [location.id, location.name]),
  );

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <header>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-700">
            PARKWISE · Administration
          </p>
          <h1 className="mt-2 text-2xl font-semibold text-slate-950 sm:text-3xl">
            Reservations
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Filter reservations and cancel only reservations that have not
            entered.
          </p>
        </header>

        <ReservationFilters
          key={[
            status ?? "",
            locationId ?? "",
            dateFilter,
            specificDate,
            vehicleType ?? "",
            slotType ?? "",
          ].join("|")}
          filters={{
            status: status ?? "",
            location: locationId ?? "",
            date: dateFilter,
            specificDate,
            vehicleType: vehicleType ?? "",
            slotType: slotType ?? "",
          }}
          statuses={reservationStatuses.map((value) => ({
            value,
            label: statusLabels[value],
          }))}
          locations={locationsResult.data}
        />
        <p aria-live="polite" className="mt-4 text-sm text-slate-600">
          {reservations.length}{" "}
          {reservations.length === 1 ? "reservation" : "reservations"}
          {specificDate && (
            <>
              {" on "}
              {new Intl.DateTimeFormat("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
                timeZone: "Asia/Manila",
              }).format(new Date(`${specificDate}T00:00:00+08:00`))}
            </>
          )}
        </p>

        {reservations.length === 0 ? (
          <p className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
            No reservations match these filters.
          </p>
        ) : (
          <section className="mt-6 space-y-4">
            {reservations.map((reservation) => {
              const profile = profileById.get(reservation.customer_id);
              const slot = slotById.get(reservation.slot_id);
              const locationName = slot
                ? locationById.get(slot.location_id) ?? "Unknown"
                : "Unknown";

              return (
                <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" key={reservation.id}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-semibold text-slate-950">{locationName} · {slot?.code ?? "Unknown slot"}</h2>
                      <p className="mt-1 text-sm text-slate-600">{profile?.full_name ?? "Unknown customer"} · {profile?.email ?? "Unknown email"}</p>
                      <p className="mt-1 break-all font-mono text-xs text-slate-500">{reservation.reservation_code}</p>
                    </div>
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{statusLabels[reservation.status]}</span>
                  </div>
                  <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                    <div><dt className="text-slate-500">Reserved</dt><dd className="mt-1 text-slate-900">{dateFormatter.format(new Date(reservation.reserved_at))}</dd></div>
                    {reservation.start_at && <div><dt className="text-slate-500">Scheduled start</dt><dd className="mt-1 text-slate-900">{dateFormatter.format(new Date(reservation.start_at))}</dd></div>}
                    {reservation.entry_at && <div><dt className="text-slate-500">Entry</dt><dd className="mt-1 text-slate-900">{dateFormatter.format(new Date(reservation.entry_at))}</dd></div>}
                    {reservation.fee_php !== null && <div><dt className="text-slate-500">Fee</dt><dd className="mt-1 text-slate-900">PHP {reservation.fee_php.toFixed(2)}</dd></div>}
                  </dl>
                  {reservation.status === "reserved" && (
                    <CancelReservationForm reservationId={reservation.id} />
                  )}
                  {reservation.cancellation_reason && (
                    <p className="mt-3 text-xs text-slate-600">Reason: {reservation.cancellation_reason}</p>
                  )}
                </article>
              );
            })}
          </section>
        )}
      </div>
    </main>
  );
}
