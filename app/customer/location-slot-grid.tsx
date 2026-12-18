"use client";

import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useActionState, useEffect, useRef, useState } from "react";
import { initialReservationActionState } from "../../lib/reservation-action-state";
import { createUnifiedReservationAction } from "./reservation-actions";

type SlotStatus = "available" | "reserved" | "occupied" | "maintenance";
type SlotType = "regular" | "motorcycle" | "pwd";
type VehicleSummary = {
  id: string;
  plate: string;
  vehicle_type: "car" | "motorcycle";
};
type BookingSlot = {
  id: string;
  code: string;
  status: SlotStatus;
  type: SlotType;
};

type LocationSlotGridProps = {
  slots: BookingSlot[];
  vehicles: VehicleSummary[];
  locationName: string;
  operatingStart: string | null;
  operatingEnd: string | null;
  carRate: number;
  motorcycleRate: number | null;
};

const slotCardClasses: Record<SlotStatus, string> = {
  available: "border-emerald-300 bg-emerald-50 text-emerald-950 hover:bg-emerald-100 focus-visible:ring-emerald-700",
  reserved: "border-amber-300 bg-amber-50 text-amber-950",
  occupied: "border-rose-300 bg-rose-50 text-rose-950",
  maintenance: "border-slate-300 bg-slate-100 text-slate-800",
};

const slotTypeLabels: Record<SlotType, string> = {
  regular: "Regular",
  motorcycle: "Motorcycle",
  pwd: "PWD",
};

const slotStatusLabels: Record<SlotStatus, string> = {
  available: "Available",
  reserved: "Reserved",
  occupied: "Occupied",
  maintenance: "Maintenance",
};

function manilaDateTimeValue(date: Date): string {
  return new Date(date.getTime() + 8 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 16);
}

function parseManilaDateTime(value: string): Date {
  return new Date(`${value}:00+08:00`);
}

function slotIcon(status: Exclude<SlotStatus, "available">) {
  if (status === "maintenance") {
    return (
      <svg aria-hidden="true" className="h-10 w-10" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24">
        <path d="M14.7 6.3a5 5 0 0 0-6.4 6.4L3 18l3 3 5.3-5.3a5 5 0 0 0 6.4-6.4l-3.1 3.1-3.5-3.5 3.6-2.6Z" />
      </svg>
    );
  }

  if (status === "occupied") {
    return (
      <svg aria-hidden="true" className="h-10 w-10" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24">
        <path d="m5 11 1.5-4.5A2 2 0 0 1 8.4 5h7.2a2 2 0 0 1 1.9 1.5L19 11" />
        <path d="M3 13a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5H3v-5Z" />
        <path d="M6 18v2m12-2v2M6 14h.01M18 14h.01" />
      </svg>
    );
  }

  return (
    <svg aria-hidden="true" className="h-10 w-10" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

export function LocationSlotGrid({
  slots,
  vehicles,
  locationName,
  operatingStart,
  operatingEnd,
  carRate,
  motorcycleRate,
}: LocationSlotGridProps) {
  const [selectedSlot, setSelectedSlot] = useState<BookingSlot | null>(null);

  useEffect(() => {
    if (!selectedSlot) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedSlot(null);
      }
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [selectedSlot]);

  return (
    <>
      <ul className="mt-3 grid auto-rows-[9rem] grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
        {slots.map((slot) => {
          const typeBadge = slot.type === "regular" ? null : (
            <span className="rounded-full border border-current/20 bg-white/70 px-2 py-0.5 text-[10px] font-semibold">
              {slotTypeLabels[slot.type]}
            </span>
          );

          return (
            <li
              aria-label={slot.status === "available" ? undefined : `${slot.code}, ${slot.status}`}
              className="min-w-0"
              key={slot.id}
            >
              {slot.status === "available" ? (
                <button
                  aria-label={`Book slot ${slot.code}${slot.type === "regular" ? "" : `, ${slotTypeLabels[slot.type]}`}`}
                  className={`relative flex h-36 w-full flex-col rounded-lg border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${slotCardClasses[slot.status]}`}
                  onClick={() => setSelectedSlot(slot)}
                  type="button"
                >
                  <span className="flex w-full items-start justify-between gap-2">
                    <span className="text-sm font-bold">{slot.code}</span>
                    {typeBadge}
                  </span>
                  <span className="mt-0.5 text-xs">Available</span>
                  {slot.type === "pwd" && (
                    <span className="mt-auto text-center text-[10px] leading-3">
                      PWD eligibility verified at check-in
                    </span>
                  )}
                </button>
              ) : (
                <div
                  className={`flex h-36 w-full flex-col rounded-lg border p-3 ${slotCardClasses[slot.status]}`}
                >
                  <span className="flex w-full items-start justify-between gap-2">
                    <span className="text-sm font-bold">{slot.code}</span>
                    {typeBadge}
                  </span>
                  <span className="mt-0.5 text-xs">{slotStatusLabels[slot.status]}</span>
                  <span className="flex flex-1 flex-col items-center justify-center">
                    {slotIcon(slot.status)}
                    <span className="mt-1 text-xs font-semibold">
                      {slotStatusLabels[slot.status]}
                    </span>
                  </span>
                  {slot.type === "pwd" && (
                    <span className="text-center text-[10px] leading-3">
                      PWD eligibility verified at check-in
                    </span>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {selectedSlot && (
        <BookingPanel
          key={selectedSlot.id}
          carRate={carRate}
          locationName={locationName}
          motorcycleRate={motorcycleRate}
          onClose={() => setSelectedSlot(null)}
          operatingEnd={operatingEnd}
          operatingStart={operatingStart}
          slot={selectedSlot}
          vehicles={vehicles}
        />
      )}
    </>
  );
}

function BookingPanel({
  slot,
  vehicles,
  locationName,
  operatingStart,
  operatingEnd,
  carRate,
  motorcycleRate,
  onClose,
}: Omit<LocationSlotGridProps, "slots"> & {
  slot: BookingSlot;
  onClose: () => void;
}) {
  const [state, formAction, isPending] = useActionState(
    createUnifiedReservationAction,
    initialReservationActionState,
  );
  const [dismissedError, setDismissedError] = useState(false);
  const [mode, setMode] = useState<"now" | "scheduled">("now");
  const [vehicleId, setVehicleId] = useState("");
  const [startAt, setStartAt] = useState(() => {
    const roundedStart = new Date();
    roundedStart.setMinutes(Math.ceil((roundedStart.getMinutes() + 1) / 15) * 15, 0, 0);
    return manilaDateTimeValue(roundedStart);
  });
  const [endAt, setEndAt] = useState(() => {
    const end = new Date();
    end.setHours(end.getHours() + 1);
    return manilaDateTimeValue(end);
  });
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const selectedVehicleId = vehicleId || vehicles[0]?.id || "";
  const selectedVehicle = vehicles.find(
    (vehicle) => vehicle.id === selectedVehicleId,
  );
  const rate = selectedVehicle?.vehicle_type === "motorcycle"
    ? motorcycleRate
    : selectedVehicle
      ? carRate
      : null;
  const estimateStart = mode === "now" ? new Date() : parseManilaDateTime(startAt);
  const estimateEnd = parseManilaDateTime(endAt);
  const durationMs = estimateEnd.getTime() - estimateStart.getTime();
  const estimatedHours = durationMs > 0 ? Math.ceil(durationMs / 3_600_000) : 0;
  const estimate = rate !== null && estimatedHours > 0
    ? (rate * estimatedHours).toFixed(2)
    : null;
  const minEndAt = mode === "now"
    ? manilaDateTimeValue(new Date())
    : startAt;

  useEffect(() => {
    closeButtonRef.current?.focus();
  }, []);

  return (
    <div className="fixed inset-0 z-50" role="presentation">
      <button
        aria-label="Close booking panel"
        className="absolute inset-0 h-full w-full cursor-default bg-slate-950/45"
        onClick={onClose}
        type="button"
      />
      <section
        aria-labelledby="booking-panel-title"
        aria-modal="true"
        className="absolute inset-x-0 bottom-0 max-h-[92dvh] overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-full md:max-w-lg md:rounded-none md:p-8"
        role="dialog"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-500">{locationName}</p>
            <h2 className="mt-1 text-xl font-semibold text-slate-950" id="booking-panel-title">
              Reserve {slot.code}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {slotTypeLabels[slot.type]} slot
              {operatingStart && operatingEnd
                ? ` · Open ${operatingStart.slice(0, 5)}–${operatingEnd.slice(0, 5)}`
                : ""}
            </p>
            {slot.type === "pwd" && (
              <p className="mt-2 text-sm font-medium text-amber-800">
                An attendant must verify PWD eligibility at check-in.
              </p>
            )}
          </div>
          <button
            aria-label="Close booking panel"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            onClick={onClose}
            ref={closeButtonRef}
            type="button"
          >
            Close
          </button>
        </div>

        {state.reservation ? (
          <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <p aria-live="polite" className="font-semibold text-emerald-900">
              {state.message}
            </p>
            <div
              aria-label={`Entry QR code for reservation ${state.reservation.code}`}
              className="mt-4 inline-flex rounded-md border border-slate-200 bg-white p-2"
              role="img"
            >
              <QRCodeSVG
                level="M"
                marginSize={4}
                size={160}
                title={`Entry QR code for ${slot.code}`}
                value={state.reservation.code}
              />
            </div>
            <p className="mt-2 break-all font-mono text-sm font-semibold text-slate-900">
              {state.reservation.code}
            </p>
            <Link
              className="mt-3 inline-flex text-sm font-semibold text-cyan-800 underline-offset-4 hover:underline"
              href="/customer/reservations"
            >
              View reservation history
            </Link>
          </div>
        ) : (
          <form
            action={formAction}
            className="mt-6 space-y-5"
            onChange={() => setDismissedError(true)}
            onSubmit={() => setDismissedError(false)}
          >
            <input name="slotId" type="hidden" value={slot.id} />
            <input name="startAt" type="hidden" value={mode === "scheduled" ? startAt : ""} />

            {vehicles.length > 0 ? (
              <label className="block text-sm font-semibold text-slate-800" htmlFor={`booking-vehicle-${slot.id}`}>
                Vehicle
                <select
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-950"
                  id={`booking-vehicle-${slot.id}`}
                  name="vehicleId"
                  onChange={(event) => setVehicleId(event.target.value)}
                  required
                  value={selectedVehicleId}
                >
                  {vehicles.map((vehicle) => (
                    <option key={vehicle.id} value={vehicle.id}>
                      {vehicle.plate} · {vehicle.vehicle_type === "car" ? "Car" : "Motorcycle"}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
                No active vehicles are registered.{" "}
                <Link className="font-semibold underline" href="/customer/vehicles">
                  Add a vehicle
                </Link>
                .
              </p>
            )}

            <fieldset>
              <legend className="text-sm font-semibold text-slate-800">When do you want to park?</legend>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <label className={`cursor-pointer rounded-lg border p-3 text-sm font-semibold focus-within:ring-2 focus-within:ring-cyan-700 ${mode === "now" ? "border-cyan-700 bg-cyan-50 text-cyan-950" : "border-slate-300 text-slate-700"}`}>
                  <input
                    checked={mode === "now"}
                    className="sr-only"
                    name="mode"
                    onChange={() => setMode("now")}
                    type="radio"
                    value="now"
                  />
                  Start now
                </label>
                <label className={`cursor-pointer rounded-lg border p-3 text-sm font-semibold focus-within:ring-2 focus-within:ring-cyan-700 ${mode === "scheduled" ? "border-cyan-700 bg-cyan-50 text-cyan-950" : "border-slate-300 text-slate-700"}`}>
                  <input
                    checked={mode === "scheduled"}
                    className="sr-only"
                    name="mode"
                    onChange={() => setMode("scheduled")}
                    type="radio"
                    value="scheduled"
                  />
                  Pick a time
                </label>
              </div>
            </fieldset>

            {mode === "now" ? (
              <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
                Start time: Now
              </p>
            ) : (
              <label className="block text-sm font-semibold text-slate-800" htmlFor={`booking-start-${slot.id}`}>
                Start time
                <input
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                  id={`booking-start-${slot.id}`}
                  min={manilaDateTimeValue(new Date())}
                  onChange={(event) => setStartAt(event.target.value)}
                  required
                  type="datetime-local"
                  value={startAt}
                />
              </label>
            )}

            <label className="block text-sm font-semibold text-slate-800" htmlFor={`booking-end-${slot.id}`}>
              End time
              <input
                className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                id={`booking-end-${slot.id}`}
                min={minEndAt}
                name="endAt"
                onChange={(event) => setEndAt(event.target.value)}
                required
                type="datetime-local"
                value={endAt}
              />
            </label>

            <div aria-live="polite" className="rounded-lg bg-indigo-50 p-3 text-sm text-indigo-950">
              <p className="font-semibold">
                {rate === null
                  ? "Rate not configured for this vehicle type."
                  : `Rate: PHP ${rate.toFixed(2)} / hour`}
              </p>
              <p className="mt-1">
                Estimated price:{" "}
                {estimate === null ? "Choose a valid end time" : `PHP ${estimate}`}
              </p>
            </div>

            {state.status === "error" && !dismissedError && (
              <p aria-live="polite" className="text-sm font-medium text-red-800" role="alert">
                {state.message}
              </p>
            )}

            <button
              className="w-full rounded-lg bg-cyan-800 px-4 py-3 text-sm font-semibold text-white hover:bg-cyan-900 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={isPending || vehicles.length === 0 || rate === null}
              type="submit"
            >
              {isPending ? "Reserving..." : "Reserve slot"}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
