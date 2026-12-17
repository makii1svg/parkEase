import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { QRCodeSVG } from "qrcode.react";
import { ParkingTimer } from "./parking/parking-timer";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";

const manilaDateTime = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const manilaDate = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});

const peso = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function currentManilaMonthRange() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const manilaOffsetMs = 8 * 60 * 60 * 1000;

  return {
    start: new Date(Date.UTC(year, month - 1, 1) - manilaOffsetMs).toISOString(),
    end: new Date(Date.UTC(year, month, 1) - manilaOffsetMs).toISOString(),
  };
}

function DashboardError() {
  return (
    <p className="text-sm text-rose-700" role="alert">
      This information couldn&apos;t be loaded. Refresh the page to try again.
    </p>
  );
}

function DashboardCard({
  title,
  icon,
  children,
  className = "",
}: {
  title: string;
  icon: "reservation" | "parking" | "vehicles" | "spent";
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm ${className}`}
    >
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
          <DashboardIcon name={icon} />
        </span>
        <h2 className="text-sm font-medium text-slate-600">{title}</h2>
      </div>
      <div className="mt-3 min-w-0">{children}</div>
    </section>
  );
}

function DashboardIcon({
  name,
}: {
  name: "reservation" | "parking" | "vehicles" | "spent";
}) {
  const paths = {
    reservation: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M16 3v4M8 3v4M3 11h18M8 15h3" />
      </>
    ),
    parking: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2M12 3v2M21 12h-2" />
      </>
    ),
    vehicles: (
      <>
        <path d="m5 11 1.5-4h11L19 11M3 11h18v7H3z" />
        <path d="M6 18v2m12-2v2M6 14h2m8 0h2" />
      </>
    ),
    spent: (
      <>
        <path d="M12 2v20M17 6.5c-.7-1-2-1.5-4-1.5-2.2 0-4 1.2-4 3s1.8 3 4 3 4 1.2 4 3-1.8 3-4 3c-2 0-3.3-.5-4-1.5" />
      </>
    ),
  };

  return (
    <svg
      aria-hidden="true"
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
    >
      {paths[name]}
    </svg>
  );
}

function formatTime(value: string) {
  return manilaDateTime.format(new Date(value));
}

function locationRateLabel(
  rates: Array<{ vehicle_type: string; rate_php: number | null }>,
) {
  const car = rates.find(
    (rate) => rate.vehicle_type === "car" && rate.rate_php !== null,
  );
  const motorcycle = rates.find(
    (rate) => rate.vehicle_type === "motorcycle" && rate.rate_php !== null,
  );
  const carRate = car?.rate_php;
  const motorcycleRate = motorcycle?.rate_php;
  const labels = [
    carRate !== null && carRate !== undefined
      ? `Car ${peso.format(carRate)}/hr`
      : null,
    motorcycleRate !== null && motorcycleRate !== undefined
      ? `Motorcycle ${peso.format(motorcycleRate)}/hr`
      : null,
  ].filter(Boolean);

  return labels.length ? labels.join(" · ") : "No rates configured";
}

export async function CustomerDashboardData() {
  await connection();
  const profile = await requireRole("customer");
  const supabase = await createClient();
  const month = currentManilaMonthRange();

  const [
    locationsResult,
    slotStatusResult,
    ratesResult,
    vehiclesResult,
    activeReservationsResult,
    recentReservationsResult,
    monthPaymentsResult,
    recentPaymentsResult,
  ] = await Promise.all([
    supabase
      .from("locations")
      .select("id,name,status,operating_hours,photo_path")
      .order("name"),
    supabase.rpc("get_public_slot_status"),
    supabase
      .from("location_vehicle_rates")
      .select("location_id,vehicle_type,rate_php"),
    supabase
      .from("vehicles")
      .select("id,plate,vehicle_type")
      .eq("owner_id", profile.user_id)
      .is("deleted_at", null)
      .order("plate"),
    supabase
      .from("reservations")
      .select(
        "id,slot_id,vehicle_id,reservation_code,status,reserved_at,start_at,end_at,entry_at,exit_at,fee_php,hourly_rate_php,updated_at",
      )
      .eq("customer_id", profile.user_id)
      .in("status", ["reserved", "occupied", "awaiting_payment"])
      .order("reserved_at", { ascending: false }),
    supabase
      .from("reservations")
      .select(
        "id,slot_id,vehicle_id,reservation_code,status,reserved_at,start_at,end_at,entry_at,exit_at,fee_php,hourly_rate_php,updated_at",
      )
      .eq("customer_id", profile.user_id)
      .order("updated_at", { ascending: false })
      .limit(20),
    supabase
      .from("payments")
      .select("id,reservation_id,amount_php,method,paid_at,voided_at")
      .gte("paid_at", month.start)
      .lt("paid_at", month.end)
      .is("voided_at", null),
    supabase
      .from("payments")
      .select("id,reservation_id,amount_php,method,paid_at,voided_at")
      .is("voided_at", null)
      .order("paid_at", { ascending: false })
      .limit(20),
  ]);

  const queryErrors = [
    locationsResult.error,
    slotStatusResult.error,
    ratesResult.error,
    vehiclesResult.error,
    activeReservationsResult.error,
    recentReservationsResult.error,
    monthPaymentsResult.error,
    recentPaymentsResult.error,
  ].filter(Boolean);
  if (queryErrors.length) {
    console.error("Customer dashboard data query failed", queryErrors);
  }

  const locations = locationsResult.data ?? [];
  const openLocations = locations.filter((location) => location.status === "open");
  const slots = slotStatusResult.data ?? [];
  const rates = ratesResult.data ?? [];
  const vehicles = vehiclesResult.data ?? [];
  const activeReservations = activeReservationsResult.data ?? [];
  const recentReservations = recentReservationsResult.data ?? [];
  const recentPayments = recentPaymentsResult.data ?? [];
  const locationById = new Map(locations.map((location) => [location.id, location]));
  const slotById = new Map(slots.map((slot) => [slot.slot_id, slot]));
  const vehicleById = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));

  const nextReservation = [...activeReservations]
    .filter((reservation) => reservation.status === "reserved")
    .sort((a, b) =>
      (a.start_at ?? a.reserved_at).localeCompare(b.start_at ?? b.reserved_at),
    )[0];
  const currentParking = [...activeReservations]
    .filter(
      (reservation) =>
        reservation.status === "occupied" ||
        reservation.status === "awaiting_payment",
    )
    .sort((a, b) =>
      (b.entry_at ?? b.updated_at).localeCompare(a.entry_at ?? a.updated_at),
    )[0];

  const monthlySpend = (monthPaymentsResult.data ?? []).reduce(
    (total, payment) => total + payment.amount_php,
    0,
  );

  const activityItems = [
    ...recentReservations.map((reservation) => {
      const slot = slotById.get(reservation.slot_id);
      const location = slot ? locationById.get(slot.location_id) : undefined;
      const vehicle = reservation.vehicle_id
        ? vehicleById.get(reservation.vehicle_id)
        : undefined;
      const statusText: Record<string, string> = {
        reserved: "Reservation made",
        occupied: "Parking started",
        awaiting_payment: "Awaiting payment",
        completed: "Parking completed",
        cancelled: "Reservation cancelled",
        expired: "Reservation expired",
      };

      return {
        key: `reservation-${reservation.id}`,
        kind: "reservation" as const,
        label: statusText[reservation.status] ?? "Reservation updated",
        detail: [vehicle?.plate, slot?.slot_code, location?.name]
          .filter(Boolean)
          .join(" · "),
        at: reservation.updated_at,
      };
    }),
    ...recentPayments.map((payment) => {
      const reservation = recentReservations.find(
        (item) => item.id === payment.reservation_id,
      );
      const slot = reservation ? slotById.get(reservation.slot_id) : undefined;
      const location = slot ? locationById.get(slot.location_id) : undefined;
      const vehicle =
        reservation?.vehicle_id && vehicleById.has(reservation.vehicle_id)
          ? vehicleById.get(reservation.vehicle_id)
          : undefined;
      const methodText: Record<string, string> = {
        cash: "Cash payment",
        manual_card: "Card payment",
        other: "Other payment",
      };

      return {
        key: `payment-${payment.id}`,
        kind: "payment" as const,
        label: methodText[payment.method] ?? "Payment recorded",
        detail: [
          vehicle?.plate,
          slot?.slot_code,
          location?.name,
          peso.format(payment.amount_php),
        ]
          .filter(Boolean)
          .join(" · "),
        at: payment.paid_at,
      };
    }),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 5);

  const locationPanelError =
    locationsResult.error || slotStatusResult.error || ratesResult.error;
  const reservationDetailsError =
    activeReservationsResult.error ||
    locationsResult.error ||
    slotStatusResult.error;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-3 py-3 sm:px-5 sm:py-4">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold text-slate-900 sm:text-2xl">
            Hi, {profile.full_name}
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {manilaDate.format(new Date())}
          </p>
        </div>
        <Link
          href="/customer/locations"
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
        >
          Reserve a slot
        </Link>
      </header>

      <div className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4">
        <DashboardCard title="Active reservation" icon="reservation">
          {reservationDetailsError ? (
            <DashboardError />
          ) : nextReservation ? (
            <>
              <p className="truncate text-xl font-bold text-slate-900">
                {slotById.get(nextReservation.slot_id)?.slot_code ?? "Reservation"}
              </p>
              <p className="mt-1 truncate text-sm text-slate-600">
                {locationById.get(
                  slotById.get(nextReservation.slot_id)?.location_id ?? "",
                )?.name ?? "Location unavailable"}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Starts {formatTime(nextReservation.start_at ?? nextReservation.reserved_at)}
              </p>
            </>
          ) : (
            <>
              <p className="text-base font-semibold text-slate-900">
                No active reservation
              </p>
              <Link
                href="/customer/locations"
                className="mt-2 inline-flex min-h-10 items-center text-sm font-semibold text-indigo-700 hover:text-indigo-800"
              >
                Reserve a slot
              </Link>
            </>
          )}
        </DashboardCard>

        <DashboardCard title="Current parking" icon="parking">
          {reservationDetailsError ? (
            <DashboardError />
          ) : currentParking ? (
            <>
              <p className="truncate text-sm font-medium text-slate-600">
                {currentParking.status === "awaiting_payment"
                  ? "Awaiting payment"
                  : [
                      slotById.get(currentParking.slot_id)?.slot_code,
                      locationById.get(
                        slotById.get(currentParking.slot_id)?.location_id ?? "",
                      )?.name,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
              </p>
              {currentParking.status === "occupied" && currentParking.entry_at ? (
                <ParkingTimer
                  entryAt={currentParking.entry_at}
                  hourlyRatePhp={currentParking.hourly_rate_php}
                  compact
                />
              ) : currentParking.status === "awaiting_payment" &&
                currentParking.fee_php !== null ? (
                <p className="mt-2 text-2xl font-bold text-slate-900">
                  {peso.format(currentParking.fee_php)}
                  <span className="ml-1 text-xs font-medium text-slate-500">
                    due
                  </span>
                </p>
              ) : (
                <DashboardError />
              )}
            </>
          ) : (
            <>
              <p className="text-base font-semibold text-slate-900">
                No current parking
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Your active parking session will appear here.
              </p>
            </>
          )}
        </DashboardCard>

        <DashboardCard title="My vehicles" icon="vehicles">
          {vehiclesResult.error ? (
            <DashboardError />
          ) : (
            <>
              <p className="text-3xl font-bold leading-none text-slate-900">
                {vehicles.length}
              </p>
              <p className="mt-2 text-sm text-slate-500">
                {vehicles.length === 0 ? "No vehicles yet" : "Registered vehicles"}
              </p>
              <Link
                href="/customer/vehicles"
                className="mt-1 inline-flex min-h-9 items-center text-sm font-semibold text-indigo-700 hover:text-indigo-800"
              >
                Manage vehicles
              </Link>
            </>
          )}
        </DashboardCard>

        <DashboardCard title="Spent this month" icon="spent">
          {monthPaymentsResult.error ? (
            <DashboardError />
          ) : (
            <>
              <p className="truncate text-2xl font-bold text-slate-900">
                {peso.format(monthlySpend)}
              </p>
              <p className="mt-2 text-sm text-slate-500">
                {monthlySpend === 0 ? "No payments this month" : "Paid parking"}
              </p>
            </>
          )}
        </DashboardCard>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-2 gap-3 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.8fr)] xl:grid-rows-1">
        <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
            <h2 className="font-semibold text-slate-900">Open locations</h2>
            <Link
              href="/customer/locations"
              className="min-h-10 inline-flex items-center text-sm font-semibold text-indigo-700 hover:text-indigo-800"
            >
              View all
            </Link>
          </div>
          {locationPanelError ? (
            <div className="p-4">
              <DashboardError />
            </div>
          ) : openLocations.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">
              No parking locations are open right now.
            </p>
          ) : (
            <ul className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto">
              {openLocations.map((location) => {
                const photoUrl = location.photo_path
                  ? supabasePhotoUrl(supabase, location.photo_path)
                  : null;
                const locationRates = rates.filter(
                  (rate) => rate.location_id === location.id,
                );
                const freeSlots = slots.filter(
                  (slot) =>
                    slot.location_id === location.id && slot.status === "available",
                ).length;

                return (
                  <li
                    key={location.id}
                    className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:px-4"
                  >
                    <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                      {photoUrl ? (
                        <Image
                          src={photoUrl}
                          alt=""
                          fill
                          sizes="64px"
                          className="object-cover"
                          unoptimized
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-[10px] text-slate-400">
                          No photo
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-semibold text-slate-900">
                        {location.name}
                      </h3>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {location.operating_hours || "Hours not provided"}
                      </p>
                      <p className="mt-1 truncate text-xs text-slate-600">
                        {locationRateLabel(locationRates)}
                      </p>
                      <p className="mt-1 text-xs font-medium text-emerald-700">
                        {freeSlots} free {freeSlots === 1 ? "slot" : "slots"}
                      </p>
                    </div>
                    <Link
                      href="/customer/locations"
                      className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg border border-indigo-200 px-4 text-sm font-semibold text-indigo-700 hover:bg-indigo-50"
                    >
                      Reserve
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)] gap-3">
          <section className="rounded-xl border border-indigo-100 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-semibold text-slate-900">Next reservation</h2>
              <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700">
                QR ticket
              </span>
            </div>
            {reservationDetailsError || vehiclesResult.error ? (
              <DashboardError />
            ) : nextReservation ? (
              <div className="flex items-center gap-4">
                <div className="shrink-0 rounded-lg border border-slate-100 bg-white p-2">
                  <QRCodeSVG
                    value={nextReservation.reservation_code}
                    size={96}
                    level="M"
                    aria-label="QR ticket for next reservation"
                  />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-lg font-bold text-slate-900">
                    {nextReservation.vehicle_id
                      ? vehicleById.get(nextReservation.vehicle_id)?.plate ??
                        "Vehicle details unavailable"
                      : "No vehicle linked"}
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    Slot{" "}
                    {slotById.get(nextReservation.slot_id)?.slot_code ??
                      "Slot details unavailable"}
                  </p>
                  <p className="mt-1 truncate text-sm text-slate-600">
                    {locationById.get(
                      slotById.get(nextReservation.slot_id)?.location_id ?? "",
                    )?.name ?? "Location details unavailable"}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {formatTime(nextReservation.start_at ?? nextReservation.reserved_at)}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-slate-500">No upcoming reservation.</p>
                <Link
                  href="/customer/locations"
                  className="min-h-10 inline-flex shrink-0 items-center text-sm font-semibold text-indigo-700 hover:text-indigo-800"
                >
                  Reserve a slot
                </Link>
              </div>
            )}
          </section>

          <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
              <h2 className="font-semibold text-slate-900">Recent activity</h2>
              <Link
                href="/customer/history"
                className="min-h-10 inline-flex items-center text-sm font-semibold text-indigo-700 hover:text-indigo-800"
              >
                History
              </Link>
            </div>
            {recentReservationsResult.error || recentPaymentsResult.error ? (
              <div className="p-4">
                <DashboardError />
              </div>
            ) : activityItems.length === 0 ? (
              <p className="p-4 text-sm text-slate-500">
                No recent reservations or payments.
              </p>
            ) : (
              <ul className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto">
                {activityItems.map((item) => (
                  <li key={item.key} className="flex items-start gap-3 px-4 py-3">
                    <span
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                        item.kind === "payment"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-indigo-50 text-indigo-700"
                      }`}
                      aria-hidden="true"
                    >
                      {item.kind === "payment" ? (
                        <DashboardIcon name="spent" />
                      ) : (
                        <DashboardIcon name="reservation" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-800">
                        {item.label}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {item.detail || "Reservation details"}
                      </p>
                    </div>
                    <time
                      className="shrink-0 text-right text-[11px] text-slate-400"
                      dateTime={item.at}
                    >
                      {formatTime(item.at)}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function supabasePhotoUrl(
  supabase: Awaited<ReturnType<typeof createClient>>,
  path: string,
) {
  return supabase.storage.from("parking-lots").getPublicUrl(path).data.publicUrl;
}

export function CustomerDashboardSkeleton() {
  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-3 py-3 sm:px-5 sm:py-4">
      <div className="flex shrink-0 items-center justify-between">
        <div className="space-y-2">
          <div className="h-7 w-48 animate-pulse rounded bg-slate-200" />
          <div className="h-4 w-36 animate-pulse rounded bg-slate-100" />
        </div>
        <div className="h-11 w-36 animate-pulse rounded-lg bg-slate-200" />
      </div>
      <div className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="h-32 animate-pulse rounded-xl border border-slate-200 bg-white p-4"
          >
            <div className="h-9 w-36 rounded bg-slate-100" />
            <div className="mt-4 h-6 w-28 rounded bg-slate-200" />
            <div className="mt-2 h-4 w-40 rounded bg-slate-100" />
          </div>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-2 gap-3 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.8fr)] xl:grid-rows-1">
        <div className="animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="grid min-h-0 grid-rows-2 gap-3">
          <div className="animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="animate-pulse rounded-xl border border-slate-200 bg-white" />
        </div>
      </div>
    </div>
  );
}
