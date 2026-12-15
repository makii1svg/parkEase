"use client";

import { QRCodeSVG } from "qrcode.react";
import { useActionState } from "react";
import type { Database } from "../../../lib/database.types";
import {
  initialVehicleActionState,
} from "../../../lib/vehicle-action-state";
import {
  deleteCustomerVehicleAction,
  regenerateVehicleQrAction,
} from "../vehicle-actions";
import { VehicleForm } from "./vehicle-form";

type Vehicle = Pick<
  Database["public"]["Tables"]["vehicles"]["Row"],
  "id" | "plate" | "make" | "model" | "vehicle_type" | "qr_payload"
>;

function Feedback({ message, status }: { message: string; status: string }) {
  if (status === "idle") {
    return null;
  }

  return (
    <p
      aria-live="polite"
      className={
        status === "error"
          ? "mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-900"
          : "mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
      }
      role={status === "error" ? "alert" : "status"}
    >
      {message}
    </p>
  );
}

export function VehicleCard({ vehicle }: { vehicle: Vehicle }) {
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteCustomerVehicleAction,
    initialVehicleActionState,
  );
  const [qrState, qrAction, qrPending] = useActionState(
    regenerateVehicleQrAction,
    initialVehicleActionState,
  );

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
            {vehicle.vehicle_type}
          </p>
          <h2 className="mt-1 text-xl font-bold tracking-wide text-slate-950">
            {vehicle.plate}
          </h2>
          {(vehicle.make || vehicle.model) && (
            <p className="mt-1 text-sm text-slate-600">
              {[vehicle.make, vehicle.model].filter(Boolean).join(" ")}
            </p>
          )}
        </div>
        <form
          action={deleteAction}
          onSubmit={(event) => {
            if (!window.confirm("Remove this vehicle? Its history will remain.")) {
              event.preventDefault();
            }
          }}
        >
          <input name="vehicleId" type="hidden" value={vehicle.id} />
          <button
            className="min-h-10 rounded-lg border border-rose-300 px-3 py-2 text-sm font-semibold text-rose-800 hover:bg-rose-50 disabled:opacity-60"
            disabled={deletePending}
            type="submit"
          >
            {deletePending ? "Removing..." : "Remove"}
          </button>
        </form>
      </div>

      <div className="mt-5 grid gap-5 border-t border-slate-100 pt-5 md:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <h3 className="font-semibold text-slate-900">Vehicle details</h3>
          <div className="mt-3">
            <VehicleForm vehicle={vehicle} />
          </div>
          <Feedback message={deleteState.message} status={deleteState.status} />
        </div>

        <section
          aria-label={`Permanent QR code for ${vehicle.plate}`}
          className="flex flex-col items-center rounded-xl border border-slate-200 bg-slate-50 p-4"
        >
          <h3 className="font-semibold text-slate-900">Vehicle QR</h3>
          <div className="mt-3 rounded-lg bg-white p-2">
            <QRCodeSVG aria-label={`QR code for ${vehicle.plate}`} value={vehicle.qr_payload} />
          </div>
          <p className="mt-2 max-w-56 break-all text-center font-mono text-xs text-slate-600">
            {vehicle.qr_payload}
          </p>
          <form
            action={qrAction}
            className="mt-3"
            onSubmit={(event) => {
              if (!window.confirm("Regenerate this QR? The current QR will stop working.")) {
                event.preventDefault();
              }
            }}
          >
            <input name="vehicleId" type="hidden" value={vehicle.id} />
            <button
              className="min-h-10 rounded-lg border border-indigo-300 px-3 py-2 text-sm font-semibold text-indigo-800 hover:bg-indigo-50 disabled:opacity-60"
              disabled={qrPending}
              type="submit"
            >
              {qrPending ? "Regenerating..." : "Regenerate QR"}
            </button>
          </form>
          <Feedback message={qrState.message} status={qrState.status} />
        </section>
      </div>
    </article>
  );
}
