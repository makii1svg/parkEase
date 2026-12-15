"use client";

import { useActionState } from "react";
import {
  initialLocationActionState,
} from "../../lib/location-action-state";
import { updateSlotStatusAction } from "./actions";

type SlotStatusFormProps = {
  slotId: string;
  status: "available" | "reserved" | "occupied" | "maintenance";
};

export function SlotStatusForm({ slotId, status }: SlotStatusFormProps) {
  const [state, formAction, isPending] = useActionState(
    updateSlotStatusAction,
    initialLocationActionState,
  );
  const canChange = status === "available" || status === "maintenance";
  const nextStatus = status === "maintenance" ? "available" : "maintenance";

  return (
    <form action={formAction} className="mt-2">
      <input name="slotId" type="hidden" value={slotId} />
      <input name="status" type="hidden" value={nextStatus} />
      <button
        className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
        disabled={!canChange || isPending}
        type="submit"
      >
        {isPending
          ? "Updating..."
          : status === "maintenance"
            ? "Mark available"
            : "Mark maintenance"}
      </button>
      {state.status === "error" && (
        <p aria-live="polite" className="mt-1 text-xs text-red-800" role="alert">
          {state.message}
        </p>
      )}
    </form>
  );
}
