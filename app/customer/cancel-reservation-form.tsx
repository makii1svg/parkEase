"use client";

import { useActionState } from "react";
import {
  initialReservationActionState,
} from "../../lib/reservation-action-state";
import { cancelReservationAction } from "./reservation-actions";

type CancelReservationFormProps = {
  reservationId: string;
};

export function CancelReservationForm({
  reservationId,
}: CancelReservationFormProps) {
  const [state, formAction, isPending] = useActionState(
    cancelReservationAction,
    initialReservationActionState,
  );

  return (
    <form action={formAction} className="mt-4">
      <input name="reservationId" type="hidden" value={reservationId} />
      {state.status === "error" && (
        <p aria-live="polite" className="mb-2 text-sm text-red-800" role="alert">
          {state.message}
        </p>
      )}
      <button
        className="rounded-lg border border-rose-300 px-4 py-2 text-sm font-semibold text-rose-800 hover:bg-rose-50 disabled:cursor-wait disabled:opacity-70"
        disabled={isPending}
        type="submit"
      >
        {isPending ? "Cancelling..." : "Cancel reservation"}
      </button>
    </form>
  );
}
