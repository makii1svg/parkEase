"use client";

import { useActionState } from "react";
import {
  initialManagementActionState,
} from "../../lib/management-action-state";
import { replaceVoidedPaymentAction } from "./management-actions";

export function ReplacePaymentForm({
  voidedPaymentId,
}: {
  voidedPaymentId: string;
}) {
  const [state, formAction, isPending] = useActionState(
    replaceVoidedPaymentAction,
    initialManagementActionState,
  );

  return (
    <form action={formAction} className="mt-4 space-y-2">
      <input name="voidedPaymentId" type="hidden" value={voidedPaymentId} />
      <label className="block text-xs font-semibold text-slate-700" htmlFor={`replacement-method-${voidedPaymentId}`}>
        Replacement method
        <select
          className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-950"
          id={`replacement-method-${voidedPaymentId}`}
          name="method"
        >
          <option value="cash">Cash</option>
          <option value="manual_card">Manual card</option>
          <option value="other">Other</option>
        </select>
      </label>
      <label className="block text-xs font-semibold text-slate-700" htmlFor={`replacement-reference-${voidedPaymentId}`}>
        Reference
        <input
          className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-950"
          id={`replacement-reference-${voidedPaymentId}`}
          maxLength={255}
          name="reference"
          type="text"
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
        className="rounded-lg border border-blue-300 px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-60"
        disabled={isPending}
        type="submit"
      >
        {isPending ? "Recording..." : "Record replacement"}
      </button>
    </form>
  );
}
