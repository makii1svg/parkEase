"use client";

import { useActionState } from "react";
import {
  initialManagementActionState,
} from "../../lib/management-action-state";
import { cancelReservationByAdminAction } from "./management-actions";

export function CancelReservationForm({
  reservationId,
}: {
  reservationId: string;
}) {
  const [state, formAction, isPending] = useActionState(
    cancelReservationByAdminAction,
    initialManagementActionState,
  );

  return (
    <form action={formAction} className="mt-4 space-y-2">
      <input name="reservationId" type="hidden" value={reservationId} />
      <label className="block text-xs font-semibold text-slate-700" htmlFor={`cancel-${reservationId}`}>
        Cancellation reason
        <textarea
          className="mt-1.5 min-h-20 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-950"
          id={`cancel-${reservationId}`}
          maxLength={500}
          name="reason"
          required
        />
      </label>
      {state.status !== "idle" && (
        <p
          aria-live="polite"
          className={state.status === "error" ? "text-xs text-rose-700" : "text-xs text-emerald-700"}
          role={state.status === "error" ? "alert" : "status"}
        >
          {state.message}
        </p>
      )}
      <button
        className="rounded-lg border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-50 disabled:opacity-60"
        disabled={isPending}
        type="submit"
      >
        {isPending ? "Cancelling..." : "Cancel reservation"}
      </button>
    </form>
  );
}
