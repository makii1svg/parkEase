"use client";

import { useActionState } from "react";
import {
  initialManagementActionState,
} from "../../../lib/management-action-state";
import { saveVehicleRateAction } from "../management-actions";

type VehicleType = "car" | "motorcycle";

export function RateForm({
  locationId,
  ratePhp,
  vehicleType,
}: {
  locationId: string;
  ratePhp: number | null;
  vehicleType: VehicleType;
}) {
  const [state, formAction, isPending] = useActionState(
    saveVehicleRateAction,
    initialManagementActionState,
  );
  const formId = `${locationId}-${vehicleType}-rate`;
  const label = vehicleType === "car" ? "Car" : "Motorcycle";

  return (
    <form action={formAction} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <input name="locationId" type="hidden" value={locationId} />
      <input name="vehicleType" type="hidden" value={vehicleType} />
      <label className="block text-sm font-semibold text-slate-900" htmlFor={formId}>
        {label} hourly rate (PHP)
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          aria-label={`${label} hourly rate in PHP`}
          className="min-h-11 w-full min-w-32 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-950 outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
          defaultValue={ratePhp === null ? "" : ratePhp.toFixed(2)}
          id={formId}
          max="99999999.99"
          min="0"
          name="ratePhp"
          placeholder="Not configured"
          required
          step="0.01"
          type="number"
        />
        <button
          className="min-h-11 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-wait disabled:opacity-70"
          disabled={isPending}
          type="submit"
        >
          {isPending ? "Saving..." : "Save"}
        </button>
      </div>
      {state.status !== "idle" && (
        <p
          aria-live="polite"
          className={`mt-2 text-sm ${
            state.status === "error" ? "text-rose-800" : "text-emerald-800"
          }`}
          role={state.status === "error" ? "alert" : "status"}
        >
          {state.message}
        </p>
      )}
    </form>
  );
}
