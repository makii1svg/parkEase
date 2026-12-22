"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { signInAction, signUpAction } from "./actions";
import { PasswordInput } from "../../components/auth/password-input";
import {
  initialAuthActionState,
  type AuthActionState,
} from "../../lib/auth-action-state";

type AuthFormProps = {
  mode: "login" | "signup";
};

export function AuthForm({ mode }: AuthFormProps) {
  const action = mode === "login" ? signInAction : signUpAction;
  const [state, formAction, isPending] = useActionState<
    AuthActionState,
    FormData
  >(action, initialAuthActionState);
  const isSignup = mode === "signup";
  const [clientValidationMessage, setClientValidationMessage] = useState("");

  function validatePassword(
    event: React.FormEvent<HTMLFormElement>,
  ): void {
    if (!isSignup) {
      return;
    }

    const password = new FormData(event.currentTarget).get("password");
    if (typeof password === "string" && password.length < 6) {
      event.preventDefault();
      setClientValidationMessage(
        "Password must be at least 6 characters.",
      );
    } else {
      setClientValidationMessage("");
    }
  }

  return (
    <section className={`w-full ${isSignup ? "max-w-2xl" : "max-w-md"} rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-950/5 sm:p-8`}>
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-cyan-700">
        PARKWISE
      </p>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">
        {isSignup ? "Create your account" : "Welcome back"}
      </h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">
        {isSignup
          ? "Sign up to find and reserve parking in Davao City."
          : "Sign in to continue to PARKWISE."}
      </p>

      <form
        action={formAction}
        className="mt-6 space-y-4"
        noValidate={isSignup}
        onSubmit={validatePassword}
      >
        {isSignup && (
          <div className="grid gap-4 sm:grid-cols-3">
            <label
              className="block text-sm font-medium text-slate-800"
              htmlFor="lastName"
            >
              Last name
              <input
                autoComplete="family-name"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 outline-none transition focus:border-cyan-700 focus:ring-2 focus:ring-cyan-700/20"
                id="lastName"
                maxLength={50}
                name="lastName"
                required
                type="text"
              />
            </label>
            <label
              className="block text-sm font-medium text-slate-800"
              htmlFor="middleName"
            >
              Middle name
              <input
                autoComplete="additional-name"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 outline-none transition focus:border-cyan-700 focus:ring-2 focus:ring-cyan-700/20"
                id="middleName"
                maxLength={50}
                name="middleName"
                type="text"
              />
            </label>
            <label
              className="block text-sm font-medium text-slate-800"
              htmlFor="firstName"
            >
              First name
              <input
                autoComplete="given-name"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 outline-none transition focus:border-cyan-700 focus:ring-2 focus:ring-cyan-700/20"
                id="firstName"
                maxLength={50}
                name="firstName"
                required
                type="text"
              />
            </label>
          </div>
        )}

        <div>
          <label
            className="mb-1.5 block text-sm font-medium text-slate-800"
            htmlFor="email"
          >
            Email address
          </label>
          <input
            autoComplete="email"
            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 outline-none transition focus:border-cyan-700 focus:ring-2 focus:ring-cyan-700/20"
            id="email"
            name="email"
            required
            type="email"
          />
        </div>

        <div>
          <label
            className="mb-1.5 block text-sm font-medium text-slate-800"
            htmlFor="password"
          >
            Password
          </label>
          <PasswordInput
            autoComplete={isSignup ? "new-password" : "current-password"}
            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 pr-12 text-slate-950 outline-none transition focus:border-cyan-700 focus:ring-2 focus:ring-cyan-700/20"
            id="password"
            maxLength={128}
            minLength={isSignup ? 6 : 1}
            name="password"
            required
          />
          {isSignup && (
            <p className="mt-1.5 text-xs text-slate-500">
              Use at least 6 characters.
            </p>
          )}
        </div>

        {clientValidationMessage && (
          <p
            aria-live="polite"
            className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800"
            role="alert"
          >
            {clientValidationMessage}
          </p>
        )}

        {state.status !== "idle" && !clientValidationMessage && (
          <p
            aria-live="polite"
            className={
              state.status === "error"
                ? "rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800"
                : "rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
            }
            role={state.status === "error" ? "alert" : "status"}
          >
            {state.message}
          </p>
        )}

        <button
          className="w-full rounded-lg bg-slate-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 disabled:cursor-wait disabled:opacity-70"
          disabled={isPending}
          type="submit"
        >
          {isPending
            ? "Please wait..."
            : isSignup
              ? "Create account"
              : "Sign in"}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-600">
        {isSignup ? "Already have an account?" : "New to PARKWISE?"}{" "}
        <Link
          className="font-semibold text-cyan-800 underline-offset-4 hover:underline"
          href={isSignup ? "/login" : "/signup"}
        >
          {isSignup ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </section>
  );
}
