import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import type { Database } from "../../lib/database.types";
import { createClient } from "../../lib/supabase/server";
import {
  AnalyticsCharts,
  type AnalyticsChartData,
} from "./analytics-charts";

const pageSize = 1000;
const reportingWindowMs = 30 * 24 * 60 * 60 * 1000;

type PaymentRecord = Pick<
  Database["public"]["Tables"]["payments"]["Row"],
  "id" | "amount_php" | "paid_at"
>;

type ReservationRecord = Pick<
  Database["public"]["Tables"]["reservations"]["Row"],
  "id" | "slot_id" | "reserved_at"
>;

type EntryRecord = Pick<
  Database["public"]["Tables"]["reservations"]["Row"],
  "id" | "entry_at"
>;

type Location = Database["public"]["Tables"]["locations"]["Row"];
type SlotStatus =
  Database["public"]["Functions"]["get_public_slot_status"]["Returns"][number];

async function loadPayments(
  supabase: SupabaseClient<Database>,
  fromIso: string,
  toIso: string,
): Promise<PaymentRecord[]> {
  const records: PaymentRecord[] = [];

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from("payments")
      .select("id, amount_php, paid_at")
      .is("voided_at", null)
      .gte("paid_at", fromIso)
      .lt("paid_at", toIso)
      .order("paid_at")
      .order("id")
      .range(offset, offset + pageSize - 1);

    if (error) {
      throw new Error(`Could not load analytics payments: ${error.message}`);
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
      .select("id, slot_id, reserved_at")
      .gte("reserved_at", fromIso)
      .lt("reserved_at", toIso)
      .order("reserved_at")
      .order("id")
      .range(offset, offset + pageSize - 1);

    if (error) {
      throw new Error(`Could not load analytics reservations: ${error.message}`);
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
      .lt("entry_at", toIso)
      .order("entry_at")
      .order("id")
      .range(offset, offset + pageSize - 1);

    if (error) {
      throw new Error(`Could not load analytics entries: ${error.message}`);
    }

    records.push(...data);
    if (data.length < pageSize) {
      return records;
    }
  }
}

const manilaDateFormatter = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const manilaHourFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Manila",
  hour: "2-digit",
  hourCycle: "h23",
});

function manilaDateKey(value: string): string {
  const parts = new Map(
    manilaDateFormatter
      .formatToParts(new Date(value))
      .map((part) => [part.type, part.value]),
  );
  const year = parts.get("year");
  const month = parts.get("month");
  const day = parts.get("day");

  if (!year || !month || !day) {
    throw new Error("Could not format an analytics date in Asia/Manila.");
  }

  return `${year}-${month}-${day}`;
}

function manilaHour(value: string): number {
  const hourPart = manilaHourFormatter
    .formatToParts(new Date(value))
    .find((part) => part.type === "hour")?.value;
  const hour = Number(hourPart);

  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new Error("Could not format an analytics hour in Asia/Manila.");
  }

  return hour;
}

function createAnalyticsData(
  locations: Location[],
  slotStatuses: SlotStatus[],
  payments: PaymentRecord[],
  reservations: ReservationRecord[],
  entries: EntryRecord[],
  todayPayments: PaymentRecord[],
  periodLabel: string,
): AnalyticsChartData {
  const locationById = new Map(
    locations.map((location) => [location.id, location]),
  );
  const locationIdBySlotId = new Map(
    slotStatuses.map((slot) => [slot.slot_id, slot.location_id]),
  );
  const revenueCentsByDay = new Map<string, number>();
  let totalRevenueCents = 0;

  for (const payment of payments) {
    const paymentCents = Math.round(payment.amount_php * 100);
    totalRevenueCents += paymentCents;
    const dateKey = manilaDateKey(payment.paid_at);
    revenueCentsByDay.set(
      dateKey,
      (revenueCentsByDay.get(dateKey) ?? 0) + paymentCents,
    );
  }

  const todayRevenueCents = todayPayments.reduce(
    (total, payment) => total + Math.round(payment.amount_php * 100),
    0,
  );

  const reservationCountsByLocation = new Map<string, number>();
  for (const reservation of reservations) {
    const locationId = locationIdBySlotId.get(reservation.slot_id);
    if (!locationId || !locationById.has(locationId)) {
      throw new Error(
        `Reservation ${reservation.id} is missing its location or slot.`,
      );
    }
    reservationCountsByLocation.set(
      locationId,
      (reservationCountsByLocation.get(locationId) ?? 0) + 1,
    );
  }

  const occupiedByLocation = new Map<string, number>();
  const reservedByLocation = new Map<string, number>();
  const availableByLocation = new Map<string, number>();
  const maintenanceByLocation = new Map<string, number>();
  let occupiedCount = 0;
  let reservedCount = 0;

  for (const slot of slotStatuses) {
    if (!locationById.has(slot.location_id)) {
      continue;
    }

    if (slot.status === "occupied") {
      occupiedCount += 1;
      occupiedByLocation.set(
        slot.location_id,
        (occupiedByLocation.get(slot.location_id) ?? 0) + 1,
      );
    } else if (slot.status === "reserved") {
      reservedCount += 1;
      reservedByLocation.set(
        slot.location_id,
        (reservedByLocation.get(slot.location_id) ?? 0) + 1,
      );
    } else if (slot.status === "available") {
      availableByLocation.set(
        slot.location_id,
        (availableByLocation.get(slot.location_id) ?? 0) + 1,
      );
    } else {
      maintenanceByLocation.set(
        slot.location_id,
        (maintenanceByLocation.get(slot.location_id) ?? 0) + 1,
      );
    }
  }

  const entriesByHour = Array.from({ length: 24 }, () => 0);
  for (const entry of entries) {
    if (!entry.entry_at) {
      continue;
    }
    const hour = manilaHour(entry.entry_at);
    entriesByHour[hour] = (entriesByHour[hour] ?? 0) + 1;
  }

  const revenue = [...revenueCentsByDay.entries()]
    .sort(([dayA], [dayB]) => dayA.localeCompare(dayB))
    .map(([day, cents]) => ({ day, amountPhp: cents / 100 }));

  const reservationsByLocation = locations
    .map((location) => ({
      code: location.code,
      name: location.name,
      count: reservationCountsByLocation.get(location.id) ?? 0,
    }))
    .filter((location) => location.count > 0);

  const occupancyByLocation = locations.map((location) => ({
    code: location.code,
    name: location.name,
    available: availableByLocation.get(location.id) ?? 0,
    reserved: reservedByLocation.get(location.id) ?? 0,
    occupied: occupiedByLocation.get(location.id) ?? 0,
    maintenance: maintenanceByLocation.get(location.id) ?? 0,
  }));
  const totalSlotCount = slotStatuses.filter((slot) =>
    locationById.has(slot.location_id),
  ).length;
  const availableCount = slotStatuses.filter(
    (slot) =>
      locationById.has(slot.location_id) && slot.status === "available",
  ).length;

  return {
    periodLabel,
    revenue,
    reservationsByLocation,
    peakHours:
      entries.length === 0
        ? []
        : entriesByHour.map((count, hour) => ({
            hour: `${String(hour).padStart(2, "0")}:00`,
            entries: count,
          })),
    occupancyByLocation,
    summary: {
      revenuePhp: totalRevenueCents / 100,
      paymentCount: payments.length,
      reservationCount: reservations.length,
      entryCount: entries.length,
      occupiedCount,
      reservedCount,
      availableCount,
      todayRevenuePhp: todayRevenueCents / 100,
      todayPaymentCount: todayPayments.length,
      totalSlotCount,
      occupancyPercent:
        totalSlotCount === 0
          ? null
          : Math.round((occupiedCount / totalSlotCount) * 1000) / 10,
    },
  };
}

export async function AdminAnalytics({
  locations,
  slotStatuses,
}: {
  locations: Location[];
  slotStatuses: SlotStatus[];
}) {
  await connection();
  const supabase = await createClient();
  const to = new Date();
  const from = new Date(to.getTime() - reportingWindowMs);
  const manilaToday = manilaDateKey(to.toISOString());
  const todayStart = new Date(`${manilaToday}T00:00:00+08:00`);
  const tomorrowStart = new Date(todayStart);
  tomorrowStart.setUTCDate(tomorrowStart.getUTCDate() + 1);
  const fromIso = from.toISOString();
  const toIso = to.toISOString();
  const [payments, reservations, entries, todayPayments] = await Promise.all([
    loadPayments(supabase, fromIso, toIso),
    loadReservations(supabase, fromIso, toIso),
    loadEntries(supabase, fromIso, toIso),
    loadPayments(
      supabase,
      todayStart.toISOString(),
      tomorrowStart.toISOString(),
    ),
  ]);
  const periodLabel = `Last 30 days · dates and hours in Asia/Manila`;
  const analyticsData = createAnalyticsData(
    locations,
    slotStatuses,
    payments,
    reservations,
    entries,
    todayPayments,
    periodLabel,
  );

  return <AnalyticsCharts data={analyticsData} />;
}
