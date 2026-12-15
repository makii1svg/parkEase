"use client";

import { useActionState } from "react";
import type { Database } from "../../../lib/database.types";
import {
  initialVehicleActionState,
} from "../../../lib/vehicle-action-state";
import { saveCustomerVehicleAction } from "../vehicle-actions";

type Vehicle = Pick<
  Database["public"]["Tables"]["vehicles"]["Row"],
  "id" | "plate" | "make" | "model" | "vehicle_type"
>;

const fieldClassName =
  "mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-950 outline-none focus:border-indigo-700 focus:ring-2 focus:ring-indigo-700/20";

export function VehicleForm({ vehicle }: { vehicle?: Vehicle }) {
  const [state, formAction, isPending] = useActionState(
    saveCustomerVehicleAction,
    initialVehicleActionState,
  );
  const formId = vehicle?.id ?? "new-vehicle";

  return (
    <form action={formAction} className="space-y-4">
      {vehicle && <input name="id" type="hidden" value={vehicle.id} />}
      <div>
        <label
          className="block text-sm font-medium text-slate-800"
          htmlFor={`${formId}-plate`}
        >
          Plate number
        </label>
        <input
          autoCapitalize="characters"
          autoComplete="off"
          className={fieldClassName}
          defaultValue={vehicle?.plate ?? ""}
          id={`${formId}-plate`}
          maxLength={20}
          name="plate"
          placeholder="ABC 1234"
          required
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label
            className="block text-sm font-medium text-slate-800"
            htmlFor={`${formId}-make`}
          >
            Make <span className="font-normal text-slate-500">(optional)</span>
          </label>
          <input
            className={fieldClassName}
            defaultValue={vehicle?.make ?? ""}
            id={`${formId}-make`}
            maxLength={60}
            name="make"
          />
        </div>
        <div>
          <label
            className="block text-sm font-medium text-slate-800"
            htmlFor={`${formId}-model`}
          >
            Model <span className="font-normal text-slate-500">(optional)</span>
          </label>
          <input
            className={fieldClassName}
            defaultValue={vehicle?.model ?? ""}
            id={`${formId}-model`}
            maxLength={60}
            name="model"
          />
        </div>
      </div>
      <div>
        <label
          className="block text-sm font-medium text-slate-800"
          htmlFor={`${formId}-type`}
        >
          Vehicle type
        </label>
        <select
          className={fieldClassName}
          defaultValue={vehicle?.vehicle_type ?? "car"}
          id={`${formId}-type`}
          name="vehicleType"
          required
        >
          <option value="car">Car</option>
          <option value="motorcycle">Motorcycle</option>
        </select>
      </div>
      {state.status !== "idle" && (
        <p
          aria-live="polite"
          className={
            state.status === "error"
              ? "rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-900"
              : "rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
          }
          role={state.status === "error" ? "alert" : "status"}
        >
          {state.message}
        </p>
      )}
      <button
        className="min-h-11 rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:cursor-wait disabled:opacity-70"
        disabled={isPending}
        type="submit"
      >
        {isPending
          ? "Saving..."
          : vehicle
            ? "Save vehicle"
            : "Add vehicle"}
      </button>
    </form>
  );
}
