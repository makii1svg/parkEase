"use client";

import { useActionState } from "react";
import { PasswordInput } from "../../../components/auth/password-input";
import {
  initialManagementActionState,
} from "../../../lib/management-action-state";
import { createAttendantAction } from "../management-actions";

export function AttendantUserForm() {
  const [state, formAction, isPending] = useActionState(
    createAttendantAction,
    initialManagementActionState,
  );

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block text-sm font-medium text-slate-800" htmlFor="attendant-last-name">
          Last name
          <input
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-950"
            autoComplete="family-name"
            id="attendant-last-name"
            maxLength={50}
            name="lastName"
            required
          />
        </label>
        <label className="block text-sm font-medium text-slate-800" htmlFor="attendant-middle-name">
          Middle name
          <input
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-950"
            autoComplete="additional-name"
            id="attendant-middle-name"
            maxLength={50}
            name="middleName"
          />
        </label>
        <label className="block text-sm font-medium text-slate-800" htmlFor="attendant-first-name">
          First name
          <input
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-950"
            autoComplete="given-name"
            id="attendant-first-name"
            maxLength={50}
            name="firstName"
            required
          />
        </label>
      </div>
      <label className="block text-sm font-medium text-slate-800" htmlFor="attendant-email">
        Email
        <input
          autoComplete="email"
          className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-950"
          id="attendant-email"
          name="email"
          required
          type="email"
        />
      </label>
      <label className="block text-sm font-medium text-slate-800" htmlFor="attendant-password">
        Temporary password
        <PasswordInput
          autoComplete="new-password"
          className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 pr-12 text-sm text-slate-950"
          id="attendant-password"
          minLength={12}
          name="password"
          required
        />
      </label>
      <p className="text-xs text-slate-500">
        Use at least 12 characters. The account is confirmed immediately and
        receives the Attendant role.
      </p>
      {state.status !== "idle" && (
        <p
          aria-live="polite"
          className={state.status === "error" ? "text-sm text-rose-700" : "text-sm text-emerald-700"}
          role={state.status === "error" ? "alert" : "status"}
        >
          {state.message}
        </p>
      )}
      <button
        className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
        disabled={isPending}
        type="submit"
      >
        {isPending ? "Creating..." : "Create attendant"}
      </button>
    </form>
  );
}
