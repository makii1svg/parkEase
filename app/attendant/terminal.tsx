"use client";

import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import {
  checkInWalkInAction,
  completeCheckoutAction,
  confirmEntryAction,
  recordManualPaymentAction,
} from "./actions";
import {
  initialAttendantActionState,
  type AttendantActionState,
} from "../../lib/attendant-action-state";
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

type AttendantMode =
  | "today"
  | "scan"
  | "check-in"
  | "check-out"
  | "payments";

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

function ActionFeedback({ state }: { state: AttendantActionState }) {
  if (state.status === "idle") {
    return null;
  }

  const isSuccess = state.status === "success";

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
      {state.receipt && (
        <dl className="mt-3 grid gap-x-4 gap-y-2 sm:grid-cols-2">
          <div>
            <dt className="text-xs opacity-75">Reservation</dt>
            <dd className="mt-0.5 break-all font-mono font-semibold">
              {state.receipt.reservationCode}
            </dd>
          </div>
          <div>
            <dt className="text-xs opacity-75">Location and slot</dt>
            <dd className="mt-0.5 font-semibold">
              {state.receipt.locationName} · {state.receipt.slotCode}
            </dd>
          </div>
          {state.receipt.amountPhp !== undefined && (
            <div>
              <dt className="text-xs opacity-75">
                {state.receipt.operation === "exit" ? "Fee due" : "Amount paid"}
              </dt>
              <dd className="mt-0.5 font-semibold">
                {phpFormatter.format(state.receipt.amountPhp)}
              </dd>
            </div>
          )}
          {state.receipt.method && (
            <div>
              <dt className="text-xs opacity-75">Payment method</dt>
              <dd className="mt-0.5 font-semibold">
                {state.receipt.method === "manual_card"
                  ? "Manual card"
                  : state.receipt.method === "cash"
                    ? "Cash"
                    : "Other"}
              </dd>
            </div>
          )}
          <div>
            <dt className="text-xs opacity-75">
              {state.receipt.operation === "entry"
                ? "Entry time"
                : state.receipt.operation === "exit"
                  ? "Exit time"
                  : "Payment time"}
            </dt>
            <dd className="mt-0.5 font-semibold">
              {dateFormatter.format(new Date(state.receipt.occurredAt))}
            </dd>
          </div>
        </dl>
      )}
      {state.receipt?.operation === "payment"
        && state.receipt.amountPhp !== undefined && (
        <ReceiptDownloadButton receipt={state.receipt} />
      )}
    </div>
  );
}

function ReservationCodeField({
  id,
  value,
  onChange,
  autoComplete,
}: {
  id: string;
  value?: string;
  onChange?: (value: string) => void;
  autoComplete?: string;
}) {
  return (
    <div>
      <label
        className="mb-1.5 block text-sm font-medium text-slate-800"
        htmlFor={id}
      >
        Reservation or vehicle code
      </label>
      <input
        autoCapitalize="characters"
        autoComplete={autoComplete ?? "off"}
        className="min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-base text-slate-950 shadow-sm outline-none placeholder:font-sans placeholder:text-slate-400 focus:border-cyan-700 focus:ring-2 focus:ring-cyan-700/20"
        id={id}
        maxLength={27}
        name="reservationCode"
        onChange={onChange ? (event) => onChange(event.target.value) : undefined}
        placeholder="PW-000000000000000000000000"
        required
        type="text"
        value={value}
      />
      <p className="mt-1.5 text-xs text-slate-500">
        Enter the code printed below the customer&apos;s QR.
      </p>
    </div>
  );
}

function EntryScanner({ onScanned }: { onScanned: (value: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scannerError, setScannerError] = useState("");

  useEffect(() => {
    if (!isScanning) {
      return;
    }

    let cancelled = false;
    let hasScanned = false;
    let stopScanning: (() => void) | undefined;

    async function startCamera(): Promise<void> {
      try {
        const { BrowserQRCodeReader } = await import("@zxing/browser");
        const video = videoRef.current;
        if (!video) {
          return;
        }

        const reader = new BrowserQRCodeReader();
        const controls = await reader.decodeFromVideoDevice(
          undefined,
          video,
          (result, _error, scannerControls) => {
            if (!result || hasScanned) {
              return;
            }

            hasScanned = true;
            scannerControls.stop();
            onScanned(result.getText());
            setIsScanning(false);
          },
        );

        if (cancelled) {
          controls.stop();
        } else {
          stopScanning = controls.stop;
        }
      } catch {
        if (!cancelled) {
          setScannerError(
            "Camera access is unavailable. Check browser permission or enter the reservation code manually.",
          );
          setIsScanning(false);
        }
      }
    }

    void startCamera();
    return () => {
      cancelled = true;
      stopScanning?.();
    };
  }, [isScanning, onScanned]);

  function toggleScanner(): void {
    setScannerError("");
    setIsScanning((current) => !current);
  }

  return (
    <div className="mb-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Scan a reservation or permanent vehicle QR, or type the code below.
        </p>
        <button
          className="min-h-11 rounded-lg border border-cyan-800 px-4 py-2 text-sm font-semibold text-cyan-900 hover:bg-cyan-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
          onClick={toggleScanner}
          type="button"
        >
          {isScanning ? "Stop camera" : "Open camera"}
        </button>
      </div>
      {isScanning && (
        <div className="mt-4 overflow-hidden rounded-xl border border-slate-300 bg-slate-950">
          <video
            aria-label="Live camera preview for scanning an entry QR code"
            autoPlay
            className="aspect-video max-h-80 w-full object-cover"
            muted
            playsInline
            ref={videoRef}
          />
        </div>
      )}
      {scannerError && (
        <p className="mt-3 text-sm text-rose-800" role="alert">
          {scannerError}
        </p>
      )}
    </div>
  );
}

export function AttendantTerminal({
  locations,
  todayReservations,
  mode,
}: {
  locations: AttendantLocation[];
  todayReservations: TodayReservation[];
  mode: AttendantMode;
}) {
  const [entryCode, setEntryCode] = useState("");
  const [entryState, entryAction, entryPending] = useActionState(
    confirmEntryAction,
    initialAttendantActionState,
  );
  const [checkoutState, checkoutAction, checkoutPending] = useActionState(
    completeCheckoutAction,
    initialAttendantActionState,
  );
  const [walkInState, walkInAction, walkInPending] = useActionState(
    checkInWalkInAction,
    initialAttendantActionState,
  );
  const [paymentState, paymentAction, paymentPending] = useActionState(
    recordManualPaymentAction,
    initialAttendantActionState,
  );
  const [locationId, setLocationId] = useState(locations[0]?.id ?? "");
  const [slotId, setSlotId] = useState(locations[0]?.slots[0]?.id ?? "");
  const selectedLocation = locations.find(
    (location) => location.id === locationId,
  );

  const onScanned = useCallback((value: string) => {
    setEntryCode(value);
  }, []);

  return (
    <div className="h-full overflow-y-auto p-1">
      {mode === "today" && (
      <section
        aria-labelledby="today-heading"
        className="scroll-mt-20 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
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
                    {dateFormatter.format(new Date(reservation.startAt))} –
                    {" "}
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

      {mode === "scan" && (
      <section
        aria-labelledby="entry-heading"
        className="scroll-mt-20 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
      >
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-800">
          Arrival
        </p>
        <h2
          className="mt-2 text-xl font-semibold text-slate-950"
          id="entry-heading"
        >
          Confirm vehicle entry
        </h2>
        <p className="mt-1 text-sm leading-6 text-slate-600">
          A valid QR code can be used once. Confirm the reservation belongs to
          the arriving customer before submitting.
        </p>
        <form action={entryAction} className="mt-5">
          <EntryScanner onScanned={onScanned} />
          <ReservationCodeField
            id="entry-reservation-code"
            onChange={setEntryCode}
            value={entryCode}
          />
          <label className="mt-4 flex min-h-11 items-center gap-3 rounded-lg border border-slate-300 bg-slate-50 px-4 text-sm font-semibold text-slate-800">
            <input
              className="h-5 w-5 accent-teal-700"
              name="pwdVerified"
              type="checkbox"
            />
            PWD eligibility verified
          </label>
          <button
            className="mt-4 min-h-11 w-full rounded-lg bg-cyan-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-900 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            disabled={entryPending}
            type="submit"
          >
            {entryPending ? "Confirming entry..." : "Confirm entry"}
          </button>
        </form>
        <ActionFeedback state={entryState} />
      </section>
      )}

      {mode === "check-out" && (
      <section
        aria-labelledby="checkout-heading"
        className="scroll-mt-20 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
      >
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-800">
          Departure and settlement
        </p>
        <h2
          className="mt-2 text-xl font-semibold text-slate-950"
          id="checkout-heading"
        >
          Check out and record payment
        </h2>
        <p className="mt-1 text-sm leading-6 text-slate-600">
          The server calculates the fee, records payment, completes the
          reservation, and releases the slot in one transaction.
        </p>
        <form action={checkoutAction} className="mt-5 space-y-4">
          <ReservationCodeField id="checkout-reservation-code" />
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                className="mb-1.5 block text-sm font-medium text-slate-800"
                htmlFor="payment-method"
              >
                Payment method
              </label>
              <select
                className="min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-950 shadow-sm outline-none focus:border-cyan-700 focus:ring-2 focus:ring-cyan-700/20"
                defaultValue="cash"
                id="checkout-method"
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
                className="mb-1.5 block text-sm font-medium text-slate-800"
                htmlFor="checkout-reference"
              >
                Reference <span className="font-normal text-slate-500">(optional)</span>
              </label>
              <input
                autoComplete="off"
                className="min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-950 shadow-sm outline-none focus:border-cyan-700 focus:ring-2 focus:ring-cyan-700/20"
                id="checkout-reference"
                maxLength={255}
                name="reference"
                type="text"
              />
            </div>
          </div>
          <button
            className="min-h-11 w-full rounded-lg bg-teal-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            disabled={checkoutPending}
            type="submit"
          >
            {checkoutPending ? "Completing checkout..." : "Complete checkout"}
          </button>
        </form>
        <ActionFeedback state={checkoutState} />
      </section>
      )}

      {mode === "check-in" && (
      <section
        aria-labelledby="walk-in-heading"
        className="scroll-mt-20 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
      >
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-800">
          Walk-in
        </p>
        <h2
          className="mt-2 text-xl font-semibold text-slate-950"
          id="walk-in-heading"
        >
          Check in a registered vehicle
        </h2>
        {locations.length === 0 ? (
          <p className="mt-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
            No open locations are available for walk-in check-in.
          </p>
        ) : (
          <form action={walkInAction} className="mt-5 space-y-4">
            <div>
              <label
                className="mb-1.5 block text-sm font-medium text-slate-800"
                htmlFor="walk-in-vehicle-code"
              >
                Permanent vehicle QR code
              </label>
              <input
                autoCapitalize="characters"
                className="min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-base text-slate-950 shadow-sm outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/20"
                id="walk-in-vehicle-code"
                name="vehicleCode"
                placeholder="PWV-..."
                required
                type="text"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  className="mb-1.5 block text-sm font-medium text-slate-800"
                  htmlFor="walk-in-location"
                >
                  Location
                </label>
                <select
                  className="min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-950"
                  id="walk-in-location"
                  name="locationId"
                  onChange={(event) => {
                    const nextLocationId = event.target.value;
                    const nextLocation = locations.find(
                      (location) => location.id === nextLocationId,
                    );
                    setLocationId(nextLocationId);
                    setSlotId(nextLocation?.slots[0]?.id ?? "");
                  }}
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
                  className="mb-1.5 block text-sm font-medium text-slate-800"
                  htmlFor="walk-in-slot"
                >
                  Available slot
                </label>
                <select
                  className="min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-950"
                  id="walk-in-slot"
                  name="slotId"
                  onChange={(event) => setSlotId(event.target.value)}
                  value={slotId}
                >
                  {selectedLocation?.slots.map((slot) => (
                    <option key={slot.id} value={slot.id}>
                      {slot.code} · {slot.slot_type}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <label className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-300 bg-slate-50 px-4 text-sm font-semibold text-slate-800">
              <input
                className="h-5 w-5 accent-teal-700"
                name="pwdVerified"
                type="checkbox"
              />
              PWD eligibility verified
            </label>
            <button
              className="min-h-11 w-full rounded-lg bg-teal-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
              disabled={walkInPending}
              type="submit"
            >
              {walkInPending ? "Checking in..." : "Check in walk-in"}
            </button>
          </form>
        )}
        <ActionFeedback state={walkInState} />
      </section>
      )}

      {mode === "payments" && (
      <section
        aria-labelledby="payment-heading"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
      >
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-800">
          Settlement
        </p>
        <h2
          className="mt-2 text-xl font-semibold text-slate-950"
          id="payment-heading"
        >
          Record manual payment
        </h2>
        <p className="mt-1 text-sm leading-6 text-slate-600">
          The server uses the recorded exit fee. Payment completes the
          reservation and releases the slot.
        </p>
        <form action={paymentAction} className="mt-5 space-y-4">
          <ReservationCodeField id="payment-reservation-code" />
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                className="mb-1.5 block text-sm font-medium text-slate-800"
                htmlFor="payment-method"
              >
                Payment method
              </label>
              <select
                className="min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-950"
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
                className="mb-1.5 block text-sm font-medium text-slate-800"
                htmlFor="payment-reference"
              >
                Reference
              </label>
              <input
                className="min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-950"
                id="payment-reference"
                maxLength={255}
                name="reference"
                type="text"
              />
            </div>
          </div>
          <button
            className="min-h-11 rounded-lg bg-teal-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-900 disabled:opacity-60"
            disabled={paymentPending}
            type="submit"
          >
            {paymentPending ? "Recording..." : "Record payment"}
          </button>
        </form>
        <ActionFeedback state={paymentState} />
      </section>
      )}
    </div>
  );
}
