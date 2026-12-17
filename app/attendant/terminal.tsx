"use client";

import Link from "next/link";
import { useActionState, useCallback, useState } from "react";
import {
  checkInWalkInAction,
  confirmEntryAction,
  confirmExitAction,
  recordManualPaymentAction,
} from "./actions";
import { AttendantCodeLookup } from "./code-lookup";
import { ReservationVehicleLink } from "./reservation-vehicle-link";
import {
  initialAttendantActionState,
  type AttendantActionState,
} from "../../lib/attendant-action-state";
import type { AttendantLookupMode, AttendantLookupRecord } from "../../lib/attendant-lookup";
import { ReceiptDownloadButton } from "./receipt-download-button";

type LocationSlot = {
  id: string;
  code: string;
  slot_type: "regular" | "motorcycle" | "pwd";
};

type AttendantLocation = {
  id: string;
  name: string;
  slots: LocationSlot[];
};

type TodayReservation = {
  id: string;
  code: string;
  status: "reserved" | "occupied" | "awaiting_payment";
  locationName: string;
  slotCode: string;
  startAt: string | null;
  endAt: string | null;
  entryAt: string | null;
};

export type TodayPayment = {
  id: string;
  plate: string | null;
  locationName: string;
  slotCode: string;
  amountPhp: number;
  method: "cash" | "manual_card" | "other";
  paidAt: string;
};

type AttendantMode = "today" | AttendantLookupMode;

const todayStatusLabels = {
  reserved: "Reserved",
  occupied: "Occupied",
  awaiting_payment: "Awaiting payment",
} as const;

const phpFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
});

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});

function ActionFeedback({
  state,
}: {
  state: AttendantActionState;
}) {
  if (state.status === "idle") {
    return null;
  }

  const isSuccess = state.status === "success";
  const receipt = state.receipt;

  return (
    <div
      aria-live={isSuccess ? "polite" : "assertive"}
      className={`mt-4 rounded-xl border p-4 text-sm ${
        isSuccess
          ? "border-emerald-200 bg-emerald-50 text-emerald-950"
          : "border-rose-200 bg-rose-50 text-rose-950"
      }`}
      role={isSuccess ? "status" : "alert"}
    >
      <p className="font-semibold">{state.message}</p>
      {receipt && (
        <dl className="mt-3 grid gap-x-4 gap-y-2 sm:grid-cols-2">
          <div>
            <dt className="text-xs opacity-75">Location and slot</dt>
            <dd className="mt-0.5 font-semibold">
              {receipt.locationName} · {receipt.slotCode}
            </dd>
          </div>
          {receipt.amountPhp !== undefined && (
            <div>
              <dt className="text-xs opacity-75">
                {receipt.operation === "exit" ? "Fee due" : "Amount paid"}
              </dt>
              <dd className="mt-0.5 font-semibold">
                {phpFormatter.format(receipt.amountPhp)}
              </dd>
            </div>
          )}
          {receipt.method && (
            <div>
              <dt className="text-xs opacity-75">Payment method</dt>
              <dd className="mt-0.5 font-semibold">
                {receipt.method === "manual_card"
                  ? "Manual card"
                  : receipt.method === "cash"
                    ? "Cash"
                    : "Other"}
              </dd>
            </div>
          )}
          <div>
            <dt className="text-xs opacity-75">Time</dt>
            <dd className="mt-0.5 font-semibold">
              {dateFormatter.format(new Date(receipt.occurredAt))}
            </dd>
          </div>
        </dl>
      )}
      {receipt?.operation === "exit" && (
        <Link
          className="mt-4 inline-flex min-h-12 items-center rounded-lg bg-teal-900 px-5 font-bold text-white hover:bg-teal-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-900"
          href={`/attendant/payments?code=${encodeURIComponent(receipt.reservationCode)}`}
        >
          Continue to Payments
        </Link>
      )}
      {receipt?.operation === "payment" && receipt.amountPhp !== undefined && (
        <ReceiptDownloadButton receipt={receipt} />
      )}
    </div>
  );
}

function formatParkedTime(seconds: number | null): string {
  if (seconds === null) {
    return "Not available";
  }

  const totalMinutes = Math.floor(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours} hr ${minutes} min` : `${minutes} min`;
}

function LookupStep({
  mode,
  initialQuery,
  onResult,
  recordOverride,
}: {
  mode: AttendantLookupMode;
  initialQuery?: string;
  onResult: (record: AttendantLookupRecord | null) => void;
  recordOverride?: AttendantLookupRecord | null;
}) {
  return (
    <AttendantCodeLookup
      initialQuery={initialQuery}
      key={`${mode}-${initialQuery ?? ""}`}
      mode={mode}
      onResult={onResult}
      recordOverride={recordOverride}
    />
  );
}

export function AttendantTerminal({
  locations,
  initialPaymentCode,
  todayPayments = [],
  todayReservations,
  mode,
}: {
  locations: AttendantLocation[];
  initialPaymentCode?: string;
  todayPayments?: TodayPayment[];
  todayReservations: TodayReservation[];
  mode: AttendantMode;
}) {
  const [lookup, setLookup] = useState<AttendantLookupRecord | null>(null);
  const [entryState, entryAction, entryPending] = useActionState(
    confirmEntryAction,
    initialAttendantActionState,
  );
  const [walkInState, walkInAction, walkInPending] = useActionState(
    checkInWalkInAction,
    initialAttendantActionState,
  );
  const [exitState, exitAction, exitPending] = useActionState(
    confirmExitAction,
    initialAttendantActionState,
  );
  const [paymentState, paymentAction, paymentPending] = useActionState(
    recordManualPaymentAction,
    initialAttendantActionState,
  );
  const [entryActionCode, setEntryActionCode] = useState<string | null>(null);
  const [checkInTab, setCheckInTab] = useState<"reservation" | "walk-in">(
    "reservation",
  );
  const [locationId, setLocationId] = useState(locations[0]?.id ?? "");
  const [slotId, setSlotId] = useState(locations[0]?.slots[0]?.id ?? "");
  const onLookupResult = useCallback(
    (record: AttendantLookupRecord | null) => {
      setLookup(record);
      if (record?.reservationCode) {
        setCheckInTab("reservation");
      }
    },
    [],
  );
  const onVehicleLinked = useCallback(
    (vehicle: {
      plate: string;
      vehicleType: "car" | "motorcycle";
    }) => {
      setLookup((current) =>
        current
          ? {
              ...current,
              plate: vehicle.plate,
              vehicleType: vehicle.vehicleType,
              entryBlockedReason:
                current.entryBlockedReason ===
                "No vehicle is linked to this reservation."
                  ? null
                  : current.entryBlockedReason,
              availableVehicles: current.availableVehicles.filter(
                (available) => available.plate !== vehicle.plate,
              ),
            }
          : current,
      );
    },
    [],
  );
  const selectedLocation = locations.find(
    (location) => location.id === locationId,
  );
  const compatibleSlots = selectedLocation?.slots.filter((slot) =>
    lookup?.vehicleType === "motorcycle"
      ? slot.slot_type === "motorcycle"
      : slot.slot_type === "regular" || slot.slot_type === "pwd",
  ) ?? [];
  const selectedSlot =
    compatibleSlots.find((slot) => slot.id === slotId) ?? compatibleSlots[0];

  return (
    <div
      className={`min-h-0 space-y-4 overflow-y-auto p-1 pb-6 ${
        mode === "today" ? "mt-5 flex-1" : "h-full"
      }`}
    >
      {mode === "today" && (
        <section
          aria-labelledby="today-heading"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
        >
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-800">
            Today
          </p>
          <h2
            className="mt-2 text-xl font-semibold text-slate-950"
            id="today-heading"
          >
            Reservations and active sessions
          </h2>
          {todayReservations.length === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
              No reservations or active sessions are scheduled for today.
            </p>
          ) : (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {todayReservations.map((reservation) => (
                <li
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                  key={reservation.id}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-950">
                        {reservation.locationName} · {reservation.slotCode}
                      </p>
                      <p className="mt-1 break-all font-mono text-xs text-slate-600">
                        {reservation.code}
                      </p>
                    </div>
                    <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-900">
                      {todayStatusLabels[reservation.status]}
                    </span>
                  </div>
                  {reservation.startAt && reservation.endAt && (
                    <p className="mt-3 text-xs text-slate-600">
                      {dateFormatter.format(new Date(reservation.startAt))} –{" "}
                      {dateFormatter.format(new Date(reservation.endAt))}
                    </p>
                  )}
                  {reservation.entryAt && (
                    <p className="mt-2 text-xs text-slate-600">
                      Entered {dateFormatter.format(new Date(reservation.entryAt))}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {mode === "check-in" && (
        <>
          <header className="rounded-2xl bg-[#0B1F3A] p-5 text-white sm:p-6">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-200">
              Vehicle arrival
            </p>
            <h1 className="mt-2 text-2xl font-bold">Check-in</h1>
            <p className="mt-2 text-sm text-slate-200">
              Entry is recorded only after you confirm the vehicle details.
            </p>
          </header>
          <LookupStep
            mode="check-in"
            onResult={onLookupResult}
            recordOverride={lookup}
          />

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <div aria-label="Check-in type" className="flex gap-2" role="tablist">
              {(["reservation", "walk-in"] as const).map((tab) => (
                <button
                  aria-selected={checkInTab === tab}
                  className={`min-h-12 flex-1 rounded-lg px-4 font-bold ${
                    checkInTab === tab
                      ? "bg-teal-900 text-white"
                      : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                  }`}
                  key={tab}
                  onClick={() => setCheckInTab(tab)}
                  role="tab"
                  type="button"
                >
                  {tab === "reservation" ? "Reservation" : "Walk-in"}
                </button>
              ))}
            </div>

            {checkInTab === "reservation" && (
              <div className="mt-4">
                {!lookup ? (
                  <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
                    Find a valid reservation above to review and confirm entry.
                  </p>
                ) : lookup.reservationStatus !== "reserved" ? (
                  <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
                    {lookup.entryBlockedReason ??
                      (lookup.reservationStatus === "expired"
                      ? "This reservation has expired and cannot be checked in. Use Walk-in to create a new session."
                      : lookup.reservationStatus === "cancelled"
                        ? "This reservation was cancelled and cannot be checked in. Use Walk-in to create a new session."
                        : lookup.reservationStatus === "completed"
                          ? "This reservation has already been checked in and completed."
                          : "This vehicle has no active reservation to check in. Use the Walk-in tab if it needs a new session.")}
                  </p>
                ) : (
                  <div className="space-y-4">
                    {lookup.entryBlockedReason && (
                      <p
                        className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm font-medium text-amber-950"
                        role="status"
                      >
                        {lookup.entryBlockedReason}
                      </p>
                    )}
                    {(!lookup.plate || !lookup.vehicleType) &&
                      lookup.reservationCode && (
                        <ReservationVehicleLink
                          onLinked={onVehicleLinked}
                          reservationCode={lookup.reservationCode}
                          slotType={lookup.slotType}
                          vehicles={lookup.availableVehicles}
                        />
                      )}
                    <form
                      action={entryAction}
                      className="space-y-4"
                      onSubmit={(event) => {
                        const formData = new FormData(event.currentTarget);
                        setEntryActionCode(
                          String(formData.get("reservationCode") ?? ""),
                        );
                      }}
                    >
                      <input
                        name="reservationCode"
                        type="hidden"
                        value={lookup.reservationCode ?? lookup.code}
                      />
                      {lookup.slotType === "pwd" && (
                        <label className="flex min-h-14 items-center gap-3 rounded-lg border border-slate-300 bg-slate-50 px-4 text-base font-semibold text-slate-800">
                          <input
                            className="h-6 w-6 accent-teal-700"
                            name="pwdVerified"
                            type="checkbox"
                          />
                          PWD eligibility verified
                        </label>
                      )}
                      <button
                        className="min-h-14 w-full rounded-lg bg-teal-800 px-5 text-base font-bold text-white hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800 disabled:cursor-wait disabled:opacity-60 sm:w-auto"
                        disabled={
                          entryPending ||
                          (entryState.status === "success" &&
                            entryState.receipt?.reservationCode ===
                              (lookup.reservationCode ?? lookup.code)) ||
                          Boolean(lookup.entryBlockedReason)
                        }
                        type="submit"
                      >
                        {entryPending ? "Confirming entry..." : "Confirm entry"}
                      </button>
                    </form>
                  </div>
                )}
                {entryActionCode ===
                  (lookup?.reservationCode ?? lookup?.code) && (
                  <ActionFeedback state={entryState} />
                )}
              </div>
            )}

            {checkInTab === "walk-in" && (
              <div className="mt-4">
                {locations.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
                    No open locations or available slots are ready for walk-in check-in.
                  </p>
                ) : !lookup?.vehicleCode ? (
                  <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
                    Find a registered vehicle above to start a walk-in check-in.
                  </p>
                ) : lookup.reservationStatus === "reserved" ||
                  lookup.reservationStatus === "occupied" ||
                  lookup.reservationStatus === "awaiting_payment" ? (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
                    This vehicle already has an active parking record. Use the Reservation tab or continue its current step.
                  </p>
                ) : (
                  <form action={walkInAction} className="space-y-4">
                    <input
                      name="vehicleCode"
                      type="hidden"
                      value={lookup.vehicleCode}
                    />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          className="mb-1.5 block text-sm font-semibold text-slate-800"
                          htmlFor="walk-in-location"
                        >
                          Location
                        </label>
                        <select
                          className="min-h-14 w-full rounded-lg border border-slate-300 bg-white px-4 text-base text-slate-950"
                          id="walk-in-location"
                          name="locationId"
                          onChange={(event) => {
                            setLocationId(event.target.value);
                            setSlotId("");
                          }}
                          required
                          value={locationId}
                        >
                          {locations.map((location) => (
                            <option key={location.id} value={location.id}>
                              {location.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label
                          className="mb-1.5 block text-sm font-semibold text-slate-800"
                          htmlFor="walk-in-slot"
                        >
                          Available slot
                        </label>
                        <select
                          className="min-h-14 w-full rounded-lg border border-slate-300 bg-white px-4 text-base text-slate-950"
                          disabled={compatibleSlots.length === 0}
                          id="walk-in-slot"
                          name="slotId"
                          onChange={(event) => setSlotId(event.target.value)}
                          required
                          value={selectedSlot?.id ?? ""}
                        >
                          <option disabled value="">
                            {compatibleSlots.length > 0
                              ? "Choose an available slot"
                              : "No available slots fit this vehicle"}
                          </option>
                          {compatibleSlots.map((slot) => (
                            <option key={slot.id} value={slot.id}>
                              {slot.code} · {slot.slot_type}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <dl className="grid gap-3 rounded-lg border border-teal-200 bg-teal-50 p-4 sm:grid-cols-3">
                      <div>
                        <dt className="text-xs font-medium text-slate-600">
                          Walk-in location
                        </dt>
                        <dd className="mt-1 font-semibold text-slate-950">
                          {selectedLocation?.name ?? "Select a location"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-slate-600">
                          Selected slot
                        </dt>
                        <dd className="mt-1 font-semibold text-slate-950">
                          {selectedSlot
                            ? `${selectedSlot.code} · ${selectedSlot.slot_type}`
                            : "Select an available slot"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-slate-600">
                          Reservation time
                        </dt>
                        <dd className="mt-1 font-semibold text-slate-950">
                          Walk-in
                        </dd>
                      </div>
                    </dl>
                    {selectedSlot?.slot_type === "pwd" && (
                      <label className="flex min-h-14 items-center gap-3 rounded-lg border border-slate-300 bg-slate-50 px-4 text-base font-semibold text-slate-800">
                        <input
                          className="h-6 w-6 accent-teal-700"
                          name="pwdVerified"
                          type="checkbox"
                        />
                        PWD eligibility verified
                      </label>
                    )}
                    <button
                      className="min-h-14 w-full rounded-lg bg-teal-800 px-5 text-base font-bold text-white hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800 disabled:cursor-wait disabled:opacity-60 sm:w-auto"
                      disabled={walkInPending || !selectedSlot}
                      type="submit"
                    >
                      {walkInPending ? "Confirming walk-in..." : "Confirm walk-in entry"}
                    </button>
                  </form>
                )}
                <ActionFeedback state={walkInState} />
              </div>
            )}
          </section>
        </>
      )}

      {mode === "check-out" && (
        <>
          <header className="rounded-2xl bg-[#0B1F3A] p-5 text-white sm:p-6">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-200">
              Vehicle departure
            </p>
            <h1 className="mt-2 text-2xl font-bold">Check-out</h1>
            <p className="mt-2 text-sm text-slate-200">
              The database calculates the fee using the saved hourly rate. The vehicle remains in the parking session until payment is recorded.
            </p>
          </header>
          <LookupStep mode="check-out" onResult={onLookupResult} />
          {lookup?.reservationStatus === "occupied" && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <h2 className="text-lg font-bold text-slate-950">Parking summary</h2>
              <dl className="mt-4 grid gap-4 sm:grid-cols-3">
                <div>
                  <dt className="text-sm text-slate-500">Entry time</dt>
                  <dd className="mt-1 font-semibold text-slate-950">
                    {lookup.entryAt
                      ? dateFormatter.format(new Date(lookup.entryAt))
                      : "Not available"}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-slate-500">Time parked</dt>
                  <dd className="mt-1 font-semibold text-slate-950">
                    {formatParkedTime(lookup.secondsParked)}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-slate-500">Estimated fee</dt>
                  <dd className="mt-1 text-xl font-bold text-teal-900">
                    {lookup.feeDuePhp === null
                      ? "Not available"
                      : phpFormatter.format(lookup.feeDuePhp)}
                  </dd>
                  {lookup.hourlyRatePhp !== null && (
                    <p className="mt-1 text-xs text-slate-500">
                      Saved rate: {phpFormatter.format(lookup.hourlyRatePhp)} per hour
                    </p>
                  )}
                </div>
              </dl>
              <form action={exitAction} className="mt-5">
                <input
                  name="reservationCode"
                  type="hidden"
                  value={lookup.reservationCode ?? lookup.code}
                />
                <button
                  className="min-h-14 w-full rounded-lg bg-teal-800 px-5 text-base font-bold text-white hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800 disabled:cursor-wait disabled:opacity-60 sm:w-auto"
                  disabled={exitPending || exitState.status === "success"}
                  type="submit"
                >
                  {exitPending ? "Confirming exit..." : "Confirm exit"}
                </button>
              </form>
              <ActionFeedback state={exitState} />
            </section>
          )}
        </>
      )}

      {mode === "payments" && (
        <>
          <header className="rounded-2xl bg-[#0B1F3A] p-5 text-white sm:p-6">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-200">
              Payment collection
            </p>
            <h1 className="mt-2 text-2xl font-bold">Payments</h1>
            <p className="mt-2 text-sm text-slate-200">
              Record payment to complete the session and release the parking slot.
            </p>
          </header>
          <LookupStep
            initialQuery={initialPaymentCode}
            mode="payments"
            onResult={onLookupResult}
          />
          {lookup?.reservationStatus === "awaiting_payment" && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <h2 className="text-lg font-bold text-slate-950">Amount due</h2>
              <p className="mt-2 text-3xl font-bold text-teal-900">
                {lookup.feeDuePhp === null
                  ? "Not available"
                  : phpFormatter.format(lookup.feeDuePhp)}
              </p>
              <p className="mt-1 text-sm text-slate-600">
                {lookup.plate ?? "Vehicle"} · {lookup.locationName} · Slot {lookup.slotCode}
              </p>
              <form action={paymentAction} className="mt-5 space-y-4">
                <input
                  name="reservationCode"
                  type="hidden"
                  value={lookup.reservationCode ?? lookup.code}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      className="mb-1.5 block text-sm font-semibold text-slate-800"
                      htmlFor="payment-method"
                    >
                      Payment method
                    </label>
                    <select
                      className="min-h-14 w-full rounded-lg border border-slate-300 bg-white px-4 text-base text-slate-950"
                      defaultValue="cash"
                      id="payment-method"
                      name="method"
                      required
                    >
                      <option value="cash">Cash</option>
                      <option value="manual_card">Manual card terminal</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label
                      className="mb-1.5 block text-sm font-semibold text-slate-800"
                      htmlFor="payment-reference"
                    >
                      Reference (optional)
                    </label>
                    <input
                      autoComplete="off"
                      className="min-h-14 w-full rounded-lg border border-slate-300 bg-white px-4 text-base text-slate-950"
                      id="payment-reference"
                      maxLength={255}
                      name="reference"
                      type="text"
                    />
                  </div>
                </div>
                <button
                  className="min-h-14 w-full rounded-lg bg-teal-800 px-5 text-base font-bold text-white hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800 disabled:cursor-wait disabled:opacity-60 sm:w-auto"
                  disabled={paymentPending || paymentState.status === "success"}
                  type="submit"
                >
                  {paymentPending ? "Recording payment..." : "Confirm payment"}
                </button>
              </form>
              <ActionFeedback state={paymentState} />
            </section>
          )}

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
              <h2 className="font-bold text-slate-950">Today&apos;s payments</h2>
              <p className="mt-1 text-sm text-slate-600">
                Recent payments recorded in Asia/Manila time.
              </p>
            </div>
            {todayPayments.length === 0 ? (
              <p className="p-5 text-sm text-slate-600">
                No payments have been recorded today.
              </p>
            ) : (
              <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                {todayPayments.map((payment) => (
                  <li
                    className="grid gap-2 px-5 py-4 sm:grid-cols-[1fr_auto] sm:items-center"
                    key={payment.id}
                  >
                    <div>
                      <p className="font-semibold text-slate-950">
                        {payment.plate ?? "Vehicle"} · {payment.locationName} · {payment.slotCode}
                      </p>
                      <p className="mt-1 text-sm text-slate-600">
                        {dateFormatter.format(new Date(payment.paidAt))} ·{" "}
                        {payment.method === "manual_card"
                          ? "Manual card"
                          : payment.method === "cash"
                            ? "Cash"
                            : "Other"}
                      </p>
                    </div>
                    <p className="text-lg font-bold text-teal-900">
                      {phpFormatter.format(payment.amountPhp)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
