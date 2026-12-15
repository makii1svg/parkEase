import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../../lib/database.types";
import type {
  ReportData,
  ReportDailyRevenue,
  ReportMonthlyRevenue,
  ReportOccupancy,
  ReportPeakHour,
  ReportRevenueByLocation,
  ReportSlotUtilization,
  ReportVehicleType,
} from "../../../lib/report-types";

const pageSize = 1000;

type PaymentRecord = {
  id: string;
  reservation_id: string;
  amount_php: number;
  paid_at: string;
};

type ReservationRecord = {
  id: string;
  slot_id: string;
  vehicle_id: string | null;
  reserved_at: string;
  entry_at: string | null;
  status:
    | "reserved"
    | "occupied"
    | "awaiting_payment"
    | "completed"
    | "cancelled"
    | "expired";
};

type EntryRecord = {
  id: string;
  entry_at: string;
};

type VehicleRecord = {
  id: string;
  vehicle_type: "car" | "motorcycle";
};

const manilaDateFormatter = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const manilaMonthFormatter = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  year: "numeric",
  month: "2-digit",
});

const manilaHourFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Manila",
  hour: "2-digit",
  hourCycle: "h23",
});

function dateParts(
  formatter: Intl.DateTimeFormat,
  value: string,
): Map<string, string> {
  return new Map(
    formatter
      .formatToParts(new Date(value))
      .map((part) => [part.type, part.value]),
  );
}

function manilaDateKey(value: string): string {
  const parts = dateParts(manilaDateFormatter, value);
  const year = parts.get("year");
  const month = parts.get("month");
  const day = parts.get("day");

  if (!year || !month || !day) {
    throw new Error("Could not format a report date in Asia/Manila.");
  }

  return `${year}-${month}-${day}`;
}

function manilaMonthKey(value: string): string {
  const parts = dateParts(manilaMonthFormatter, value);
  const year = parts.get("year");
  const month = parts.get("month");

  if (!year || !month) {
    throw new Error("Could not format a report month in Asia/Manila.");
  }

  return `${year}-${month}`;
}

function manilaHour(value: string): number {
  const hourPart = manilaHourFormatter
    .formatToParts(new Date(value))
    .find((part) => part.type === "hour")?.value;
  const hour = Number(hourPart);

  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new Error("Could not format a report hour in Asia/Manila.");
  }

  return hour;
}

async function loadPayments(
  supabase: SupabaseClient<Database>,
  fromIso: string,
  toIso: string,
): Promise<PaymentRecord[]> {
  const records: PaymentRecord[] = [];

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from("payments")
      .select("id, reservation_id, amount_php, paid_at")
      .is("voided_at", null)
      .gte("paid_at", fromIso)
      .lte("paid_at", toIso)
      .order("paid_at")
      .order("id")
      .range(offset, offset + pageSize - 1);

    if (error) {
      throw new Error(`Could not load report payments: ${error.message}`);
    }

    records.push(...data);
    if (data.length < pageSize) {
      return records;
    }
  }
}

async function loadReservations(
  supabase: SupabaseClient<Database>,
  fromIso: string,
  toIso: string,
): Promise<ReservationRecord[]> {
  const records: ReservationRecord[] = [];

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from("reservations")
      .select(
        "id, slot_id, vehicle_id, reserved_at, entry_at, status",
      )
      .gte("reserved_at", fromIso)
      .lte("reserved_at", toIso)
      .order("reserved_at")
      .order("id")
      .range(offset, offset + pageSize - 1);

    if (error) {
      throw new Error(`Could not load report reservations: ${error.message}`);
    }

    records.push(...data);
    if (data.length < pageSize) {
      return records;
    }
  }
}

async function loadEntries(
  supabase: SupabaseClient<Database>,
  fromIso: string,
  toIso: string,
): Promise<EntryRecord[]> {
  const records: EntryRecord[] = [];

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from("reservations")
      .select("id, entry_at")
      .gte("entry_at", fromIso)
      .lte("entry_at", toIso)
      .order("entry_at")
      .order("id")
      .range(offset, offset + pageSize - 1);

    if (error) {
      throw new Error(`Could not load report entries: ${error.message}`);
    }

    records.push(
      ...data.filter(
        (entry): entry is EntryRecord =>
          entry.entry_at !== null,
      ),
    );
    if (data.length < pageSize) {
      return records;
    }
  }
}

async function loadPaymentReservations(
  supabase: SupabaseClient<Database>,
  reservationIds: string[],
): Promise<ReservationRecord[]> {
  const records: ReservationRecord[] = [];

  for (let offset = 0; offset < reservationIds.length; offset += pageSize) {
    const chunk = reservationIds.slice(offset, offset + pageSize);
    const { data, error } = await supabase
      .from("reservations")
      .select(
        "id, slot_id, vehicle_id, reserved_at, entry_at, status",
      )
      .in("id", chunk);

    if (error) {
      throw new Error(
        `Could not load payment reservations: ${error.message}`,
      );
    }
    records.push(...data);
  }

  return records;
}

async function loadVehicles(
  supabase: SupabaseClient<Database>,
  vehicleIds: string[],
): Promise<VehicleRecord[]> {
  const records: VehicleRecord[] = [];

  for (let offset = 0; offset < vehicleIds.length; offset += pageSize) {
    const chunk = vehicleIds.slice(offset, offset + pageSize);
    const { data, error } = await supabase
      .from("vehicles")
      .select("id, vehicle_type")
      .in("id", chunk);

    if (error) {
      throw new Error(`Could not load report vehicles: ${error.message}`);
    }
    records.push(...data);
  }

  return records;
}

export function parseReportRange(
  fromDate: string | undefined,
  toDate: string | undefined,
): {
  fromDate: string;
  toDate: string;
  fromIso: string;
  toIso: string;
} {
  const today = manilaDateKey(new Date().toISOString());
  const defaultFrom = new Date(
    `${today}T00:00:00+08:00`,
  );
  defaultFrom.setDate(defaultFrom.getDate() - 30);
  const defaultFromDate = manilaDateKey(defaultFrom.toISOString());
  const parsedFrom = fromDate ?? defaultFromDate;
  const parsedTo = toDate ?? today;
  const fromTimestamp = Date.parse(`${parsedFrom}T00:00:00+08:00`);
  const toTimestamp = Date.parse(`${parsedTo}T00:00:00+08:00`);

  if (
    !Number.isFinite(fromTimestamp)
    || !Number.isFinite(toTimestamp)
    || parsedFrom > parsedTo
  ) {
    throw new Error("Enter a valid report date range.");
  }

  return {
    fromDate: parsedFrom,
    toDate: parsedTo,
    fromIso: `${parsedFrom}T00:00:00+08:00`,
    toIso: `${parsedTo}T23:59:59.999+08:00`,
  };
}

export async function createReportData(
  supabase: SupabaseClient<Database>,
  fromDate: string,
  toDate: string,
): Promise<ReportData> {
  const range = parseReportRange(fromDate, toDate);
  const [
    payments,
    reservations,
    entries,
    locationsResult,
    slotsResult,
    slotStatusResult,
  ] = await Promise.all([
    loadPayments(supabase, range.fromIso, range.toIso),
    loadReservations(supabase, range.fromIso, range.toIso),
    loadEntries(supabase, range.fromIso, range.toIso),
    supabase.from("locations").select("id, code, name").order("name"),
    supabase
      .from("slots")
      .select("id, location_id, code, slot_type, status"),
    supabase.rpc("get_public_slot_status"),
  ]);

  if (locationsResult.error) {
    throw new Error(
      `Could not load report locations: ${locationsResult.error.message}`,
    );
  }
  if (slotsResult.error) {
    throw new Error(`Could not load report slots: ${slotsResult.error.message}`);
  }
  if (slotStatusResult.error) {
    throw new Error(
      `Could not load report occupancy: ${slotStatusResult.error.message}`,
    );
  }

  const paymentReservationIds = [
    ...new Set(payments.map((payment) => payment.reservation_id)),
  ];
  const vehicleIds = [
    ...new Set(
      reservations
        .map((reservation) => reservation.vehicle_id)
        .filter((vehicleId): vehicleId is string => vehicleId !== null),
    ),
  ];
  const [paymentReservations, vehicles] = await Promise.all([
    loadPaymentReservations(supabase, paymentReservationIds),
    loadVehicles(supabase, vehicleIds),
  ]);

  const locationById = new Map(
    locationsResult.data.map((location) => [location.id, location]),
  );
  const slotById = new Map(
    slotsResult.data.map((slot) => [slot.id, slot]),
  );
  const paymentReservationById = new Map(
    paymentReservations.map((reservation) => [reservation.id, reservation]),
  );
  const vehicleById = new Map(
    vehicles.map((vehicle) => [vehicle.id, vehicle]),
  );

  const revenueCentsByDay = new Map<string, number>();
  const paymentCountByDay = new Map<string, number>();
  const revenueCentsByMonth = new Map<string, number>();
  const paymentCountByMonth = new Map<string, number>();
  const revenueCentsByLocation = new Map<string, number>();
  const paymentCountByLocation = new Map<string, number>();
  let totalRevenueCents = 0;

  for (const payment of payments) {
    const cents = Math.round(payment.amount_php * 100);
    const day = manilaDateKey(payment.paid_at);
    const month = manilaMonthKey(payment.paid_at);
    totalRevenueCents += cents;
    revenueCentsByDay.set(
      day,
      (revenueCentsByDay.get(day) ?? 0) + cents,
    );
    paymentCountByDay.set(day, (paymentCountByDay.get(day) ?? 0) + 1);
    revenueCentsByMonth.set(
      month,
      (revenueCentsByMonth.get(month) ?? 0) + cents,
    );
    paymentCountByMonth.set(
      month,
      (paymentCountByMonth.get(month) ?? 0) + 1,
    );

    const reservation = paymentReservationById.get(payment.reservation_id);
    if (!reservation) {
      throw new Error(
        `Payment ${payment.id} is missing its reservation.`,
      );
    }
    const slot = slotById.get(reservation.slot_id);
    if (!slot || !locationById.has(slot.location_id)) {
      throw new Error(
        `Payment ${payment.id} is missing its location or slot.`,
      );
    }
    revenueCentsByLocation.set(
      slot.location_id,
      (revenueCentsByLocation.get(slot.location_id) ?? 0) + cents,
    );
    paymentCountByLocation.set(
      slot.location_id,
      (paymentCountByLocation.get(slot.location_id) ?? 0) + 1,
    );
  }

  const dailyRevenue: ReportDailyRevenue[] = [
    ...revenueCentsByDay.entries(),
  ]
    .sort(([dayA], [dayB]) => dayA.localeCompare(dayB))
    .map(([date, cents]) => ({
      date,
      revenuePhp: cents / 100,
      paymentCount: paymentCountByDay.get(date) ?? 0,
    }));

  const monthlyRevenue: ReportMonthlyRevenue[] = [
    ...revenueCentsByMonth.entries(),
  ]
    .sort(([monthA], [monthB]) => monthA.localeCompare(monthB))
    .map(([month, cents]) => ({
      month,
      revenuePhp: cents / 100,
      paymentCount: paymentCountByMonth.get(month) ?? 0,
    }));

  const occupancyByLocation = new Map<
    string,
    Omit<ReportOccupancy, "locationCode" | "locationName" | "occupancyPercent">
  >();
  for (const location of locationsResult.data) {
    occupancyByLocation.set(location.id, {
      available: 0,
      reserved: 0,
      occupied: 0,
      maintenance: 0,
      total: 0,
    });
  }

  for (const slot of slotStatusResult.data) {
    const current = occupancyByLocation.get(slot.location_id);
    if (!current) {
      continue;
    }
    current.total += 1;
    if (slot.status === "available") {
      current.available += 1;
    } else if (slot.status === "reserved") {
      current.reserved += 1;
    } else if (slot.status === "occupied") {
      current.occupied += 1;
    } else {
      current.maintenance += 1;
    }
  }

  const occupancy: ReportOccupancy[] = locationsResult.data.map((location) => {
    const current = occupancyByLocation.get(location.id) ?? {
      available: 0,
      reserved: 0,
      occupied: 0,
      maintenance: 0,
      total: 0,
    };
    return {
      locationCode: location.code,
      locationName: location.name,
      ...current,
      occupancyPercent:
        current.total === 0
          ? null
          : Math.round((current.occupied / current.total) * 1000) / 10,
    };
  });

  const entriesByHour = Array.from({ length: 24 }, () => 0);
  for (const entry of entries) {
    entriesByHour[manilaHour(entry.entry_at)] += 1;
  }
  const peakHours: ReportPeakHour[] = entriesByHour.map((count, hour) => ({
    hour: `${String(hour).padStart(2, "0")}:00`,
    entries: count,
  }));

  const vehicleTypeCounts = {
    Car: 0,
    Motorcycle: 0,
    "Legacy / unknown": 0,
  };
  for (const reservation of reservations) {
    if (!reservation.vehicle_id) {
      vehicleTypeCounts["Legacy / unknown"] += 1;
      continue;
    }
    const vehicle = vehicleById.get(reservation.vehicle_id);
    if (!vehicle) {
      throw new Error(
        `Reservation ${reservation.id} is missing its vehicle.`,
      );
    }
    vehicleTypeCounts[
      vehicle.vehicle_type === "car" ? "Car" : "Motorcycle"
    ] += 1;
  }
  const vehicleTypes: ReportVehicleType[] = (
    [
      "Car",
      "Motorcycle",
      "Legacy / unknown",
    ] as const
  ).map((vehicleType) => ({
    vehicleType,
    count: vehicleTypeCounts[vehicleType],
  }));

  const slotCountByLocation = new Map<string, number>();
  const reservationCountByLocation = new Map<string, number>();
  for (const slot of slotsResult.data) {
    slotCountByLocation.set(
      slot.location_id,
      (slotCountByLocation.get(slot.location_id) ?? 0) + 1,
    );
  }
  for (const reservation of reservations) {
    const slot = slotById.get(reservation.slot_id);
    if (!slot) {
      throw new Error(
        `Reservation ${reservation.id} is missing its slot.`,
      );
    }
    reservationCountByLocation.set(
      slot.location_id,
      (reservationCountByLocation.get(slot.location_id) ?? 0) + 1,
    );
  }

  const slotUtilization: ReportSlotUtilization[] =
    locationsResult.data.map((location) => {
      const slotCount = slotCountByLocation.get(location.id) ?? 0;
      const reservationCount =
        reservationCountByLocation.get(location.id) ?? 0;
      return {
        locationCode: location.code,
        locationName: location.name,
        slotCount,
        reservationCount,
        utilizationPercent:
          slotCount === 0
            ? 0
            : Math.round((reservationCount / slotCount) * 1000) / 10,
      };
    });

  const revenueByLocation: ReportRevenueByLocation[] =
    locationsResult.data.map((location) => {
      const cents = revenueCentsByLocation.get(location.id) ?? 0;
      return {
        locationCode: location.code,
        locationName: location.name,
        revenuePhp: cents / 100,
        paymentCount: paymentCountByLocation.get(location.id) ?? 0,
      };
    });

  const occupiedCount = occupancy.reduce(
    (total, location) => total + location.occupied,
    0,
  );
  const totalSlotCount = occupancy.reduce(
    (total, location) => total + location.total,
    0,
  );

  return {
    periodLabel: `${fromDate} to ${toDate} · Asia/Manila`,
    fromDate,
    toDate,
    dailyRevenue,
    monthlyRevenue,
    occupancy,
    peakHours,
    vehicleTypes,
    slotUtilization,
    revenueByLocation,
    summary: {
      revenuePhp: totalRevenueCents / 100,
      paymentCount: payments.length,
      reservationCount: reservations.length,
      entryCount: entries.length,
      occupiedCount,
      totalSlotCount,
    },
  };
}
