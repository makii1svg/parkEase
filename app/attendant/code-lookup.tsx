"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import { lookupAttendantParkingAction } from "./actions";
import type {
  AttendantLookupMode,
  AttendantLookupOutcome,
  AttendantLookupRecord,
} from "../../lib/attendant-lookup";

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});

const reservationStatusLabels = {
  reserved: "Reserved",
  occupied: "Checked in",
  awaiting_payment: "Awaiting payment",
  completed: "Completed",
  cancelled: "Cancelled",
  expired: "Expired",
} as const;

function Field({
  label,
  value,
}: {
  label: string;
  value: string | null | undefined;
}) {
  return (
    <div>
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-1 break-words text-sm font-semibold text-slate-900">
        {value || "Not available"}
      </dd>
    </div>
  );
}

function LookupCard({ record }: { record: AttendantLookupRecord }) {
  const reservationTime = record.startAt ?? record.reservedAt;

  return (
    <section
      aria-label="Vehicle details"
      className="mt-4 rounded-xl border border-teal-200 bg-teal-50/60 p-4 sm:p-5"
    >
      <h3 className="text-base font-bold text-slate-950">Vehicle found</h3>
      <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field
          label="Plate number"
          value={
            record.plate ??
            (record.reservationStatus === "reserved" ? "No vehicle linked" : null)
          }
        />
        <Field
          label="Vehicle type"
          value={
            record.vehicleType === "car"
              ? "Car"
              : record.vehicleType === "motorcycle"
                ? "Motorcycle"
                : record.reservationStatus === "reserved"
                  ? "No vehicle linked"
                  : null
          }
        />
        <Field label="Customer" value={record.customerName} />
        <Field
          label="Status"
          value={
            record.reservationStatus
              ? reservationStatusLabels[record.reservationStatus]
              : "Walk-in vehicle"
          }
        />
        <Field
          label="Slot"
          value={record.slotCode ? `${record.slotCode}${record.slotType === "pwd" ? " · PWD" : ""}` : null}
        />
        <Field label="Location" value={record.locationName} />
        <Field
          label="Reservation time"
          value={
            reservationTime
              ? dateFormatter.format(new Date(reservationTime))
              : "Walk-in"
          }
        />
        {record.entryAt && (
          <Field
            label="Entry time"
            value={dateFormatter.format(new Date(record.entryAt))}
          />
        )}
      </dl>
    </section>
  );
}

export function AttendantCodeLookup({
  mode,
  initialQuery = "",
  onResult,
  recordOverride,
}: {
  mode: AttendantLookupMode;
  initialQuery?: string;
  onResult: (record: AttendantLookupRecord | null) => void;
  recordOverride?: AttendantLookupRecord | null;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [query, setQuery] = useState(initialQuery);
  const [outcome, setOutcome] = useState<AttendantLookupOutcome | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scannerError, setScannerError] = useState("");
  const [isPending, startTransition] = useTransition();

  const runLookup = useCallback(
    (value: string) => {
      const normalized = value.trim();
      setQuery(value);
      setScannerError("");
      setOutcome(null);
      onResult(null);

      if (!normalized) {
        setOutcome({ kind: "error", message: "Enter a QR code or plate number." });
        return;
      }

      startTransition(async () => {
        const result = await lookupAttendantParkingAction({
          query: normalized,
          mode,
        });
        setOutcome(result);
        onResult(result.kind === "found" ? result.record : null);
      });
    },
    [mode, onResult],
  );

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
            setIsScanning(false);
            runLookup(result.getText());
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
            "Camera access is unavailable. Check browser permission or enter a code or plate manually.",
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
  }, [isScanning, runLookup]);

  function submitLookup(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    runLookup(query);
  }

  return (
    <section
      aria-label="Find a vehicle"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-950">
            Scan or find a vehicle
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Use a reservation QR, permanent vehicle QR, or plate number.
          </p>
        </div>
        <button
          className="min-h-12 rounded-lg border border-cyan-800 px-5 text-sm font-bold text-cyan-950 hover:bg-cyan-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
          onClick={() => {
            setScannerError("");
            setIsScanning((current) => !current);
          }}
          type="button"
        >
          {isScanning ? "Stop camera" : "Open camera"}
        </button>
      </div>

      {isScanning && (
        <div className="mt-4 overflow-hidden rounded-xl border border-slate-300 bg-slate-950">
          <video
            aria-label="Live camera preview for scanning a parking QR code"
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

      <form className="mt-4 flex flex-col gap-3 sm:flex-row" onSubmit={submitLookup}>
        <label className="sr-only" htmlFor={`attendant-lookup-${mode}`}>
          QR code or plate number
        </label>
        <input
          autoCapitalize="characters"
          autoComplete="off"
          className="min-h-14 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-4 font-mono text-base text-slate-950 shadow-sm outline-none placeholder:font-sans placeholder:text-slate-400 focus:border-cyan-700 focus:ring-2 focus:ring-cyan-700/20"
          id={`attendant-lookup-${mode}`}
          maxLength={128}
          onChange={(event) => {
            setQuery(event.target.value);
            setOutcome(null);
            onResult(null);
          }}
          placeholder="Scan code or enter plate"
          disabled={isPending}
          value={query}
        />
        <button
          className="min-h-14 rounded-lg bg-cyan-900 px-6 text-base font-bold text-white hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-900 disabled:cursor-wait disabled:opacity-60"
          disabled={isPending}
          type="submit"
        >
          {isPending ? "Searching..." : "Find vehicle"}
        </button>
      </form>

      {outcome?.kind === "found" && (
        <LookupCard
          record={
            recordOverride &&
            recordOverride.reservationCode === outcome.record.reservationCode
              ? recordOverride
              : outcome.record
          }
        />
      )}
      {outcome?.kind === "matches" && (
        <section
          aria-label="Reservations and sessions matching the plate"
          className="mt-4"
        >
          <h3 className="font-bold text-slate-950">
            Matching reservations and sessions for today
          </h3>
          <ul className="mt-3 max-h-96 space-y-3 overflow-y-auto pr-1">
            {outcome.records.map((record) => (
              <li
                className="rounded-xl border border-slate-200 bg-slate-50 p-3"
                key={record.reservationCode ?? record.code}
              >
                <LookupCard record={record} />
                <button
                  className="mt-3 min-h-12 w-full rounded-lg bg-cyan-900 px-5 text-base font-bold text-white hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-900"
                  onClick={() =>
                    runLookup(record.reservationCode ?? record.code)
                  }
                  type="button"
                >
                  Review this reservation or session
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {outcome?.kind === "wrong-step" && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950" role="status">
          <p className="font-semibold">{outcome.message}</p>
          <Link
            className="inline-flex min-h-11 items-center rounded-lg bg-amber-900 px-4 font-semibold text-white hover:bg-amber-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-900"
            href={outcome.href}
          >
            Go to the right step
          </Link>
        </div>
      )}
      {(outcome?.kind === "not-found" || outcome?.kind === "error") && (
        <p
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-950"
          role="alert"
        >
          {outcome.message}
        </p>
      )}
      {isPending && (
        <p className="mt-3 text-sm text-slate-600" role="status">
          Looking up the vehicle...
        </p>
      )}
    </section>
  );
}
