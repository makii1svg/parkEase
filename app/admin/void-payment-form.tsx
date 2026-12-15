"use client";

import { useActionState } from "react";
import {
  initialManagementActionState,
} from "../../lib/management-action-state";
import { voidPaymentAction } from "./management-actions";

export function VoidPaymentForm({ paymentId }: { paymentId: string }) {
  const [state, formAction, isPending] = useActionState(
    voidPaymentAction,
    initialManagementActionState,
  );

  return (
    <form action={formAction} className="mt-4 space-y-2">
      <input name="paymentId" type="hidden" value={paymentId} />
      <label className="block text-xs font-semibold text-slate-700" htmlFor={`void-${paymentId}`}>
        Void reason
        <textarea
          className="mt-1.5 min-h-20 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-950"
          id={`void-${paymentId}`}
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
        {isPending ? "Voiding..." : "Void payment"}
      </button>
    </form>
  );
}
