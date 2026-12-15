"use client";

import { useActionState } from "react";
import type { Database } from "../../../lib/database.types";
import {
  initialManagementActionState,
} from "../../../lib/management-action-state";
import { saveParkingSettingsAction } from "../management-actions";

type Settings = Database["public"]["Tables"]["parking_settings"]["Row"];

const fieldClassName =
  "mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-950 outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20";

export function SettingsForm({ settings }: { settings: Settings }) {
  const [state, formAction, isPending] = useActionState(
    saveParkingSettingsAction,
    initialManagementActionState,
  );

  return (
    <form
      action={formAction}
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-sm font-medium text-slate-800" htmlFor="grace-period">
            Reservation grace period (minutes)
          </label>
          <input
            className={fieldClassName}
            defaultValue={settings.reservation_grace_period_minutes}
            id="grace-period"
            min="0"
            name="reservationGracePeriodMinutes"
            required
            step="1"
            type="number"
          />
          <p className="mt-1 text-xs text-slate-500">Default: 30 minutes.</p>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-800" htmlFor="booking-window">
            Booking window (days)
          </label>
          <input
            className={fieldClassName}
            defaultValue={settings.booking_window_days ?? ""}
            id="booking-window"
            min="1"
            name="bookingWindowDays"
            placeholder="Not configured"
            step="1"
            type="number"
          />
          <p className="mt-1 text-xs text-slate-500">
            Leave blank until you decide the advance-booking window.
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-800" htmlFor="early-arrival">
            Early arrival allowance (minutes)
          </label>
          <input
            className={fieldClassName}
            defaultValue={settings.early_arrival_allowance_minutes ?? ""}
            id="early-arrival"
            min="0"
            name="earlyArrivalAllowanceMinutes"
            placeholder="Not configured"
            step="1"
            type="number"
          />
          <p className="mt-1 text-xs text-slate-500">
            Leave blank until you decide the arrival allowance.
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-800" htmlFor="cancellation-cutoff">
            Cancellation cutoff (minutes before start)
          </label>
          <input
            className={fieldClassName}
            defaultValue={settings.cancellation_cutoff_minutes ?? ""}
            id="cancellation-cutoff"
            min="0"
            name="cancellationCutoffMinutes"
            placeholder="Not configured"
            step="1"
            type="number"
          />
          <p className="mt-1 text-xs text-slate-500">
            Leave blank until you decide the cancellation cutoff.
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-800" htmlFor="slot-limit">
            Slot limit per location (1–20)
          </label>
          <input
            className={fieldClassName}
            defaultValue={settings.slot_limit}
            id="slot-limit"
            max="20"
            min="1"
            name="slotLimit"
            required
            step="1"
            type="number"
          />
          <p className="mt-1 text-xs text-slate-500">
            Lowering this limit blocks new slots; it never removes existing ones.
          </p>
        </div>
      </div>

      <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
        Scheduled booking will remain unavailable until the booking window,
        early arrival allowance, cancellation cutoff, and location hours are
        configured.
      </p>

      {state.status !== "idle" && (
        <p
          aria-live="polite"
          className={`mt-4 text-sm ${
            state.status === "error" ? "text-rose-800" : "text-emerald-800"
          }`}
          role={state.status === "error" ? "alert" : "status"}
        >
          {state.message}
        </p>
      )}

      <button
        className="mt-5 min-h-11 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-wait disabled:opacity-70"
        disabled={isPending}
        type="submit"
      >
        {isPending ? "Saving settings..." : "Save settings"}
      </button>
    </form>
  );
}
