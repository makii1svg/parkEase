"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getProfileForUser, getRoleHomePath } from "../../lib/auth";
import type { AuthActionState } from "../../lib/auth-action-state";
import { createClient } from "../../lib/supabase/server";

const signupSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name.").max(100),
  email: z.email("Enter a valid email address.").trim().toLowerCase(),
  password: z.string().min(6, "Password must be at least 6 characters.").max(128),
});

const loginSchema = z.object({
  email: z.email("Enter a valid email address.").trim().toLowerCase(),
  password: z.string().min(1, "Enter your password.").max(128),
});

function firstIssueMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Check the information and try again.";
}

function getEmailConfirmationUrl(): string {
  const siteUrl = process.env.PARKWISE_SITE_URL;

  if (!siteUrl) {
    throw new Error("PARKWISE_SITE_URL is not configured.");
  }

  const url = new URL(siteUrl);

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("PARKWISE_SITE_URL must use HTTP or HTTPS.");
  }

  url.pathname = "/auth/callback";
  url.search = "";
  url.hash = "";
  return url.toString();
}

export async function signUpAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = signupSchema.safeParse({
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { status: "error", message: firstIssueMessage(parsed.error) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: getEmailConfirmationUrl(),
    },
  });

  if (error) {
    console.error("Signup error:", error.code, error.message);
    return {
      status: "error",
      message: error.message,
    };
  }

  if (!data.session) {
    return {
      status: "success",
      message: "Account created. Check your email to confirm your address.",
    };
  }

  revalidatePath("/", "layout");
  redirect("/customer");
}

export async function signInAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { status: "error", message: firstIssueMessage(parsed.error) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error || !data.user) {
    return { status: "error", message: "Invalid email or password." };
  }

  const profile = await getProfileForUser(supabase, data.user.id);
  revalidatePath("/", "layout");
  redirect(getRoleHomePath(profile.role));
}

export async function signOutAction(): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();

  if (error) {
    throw new Error(`Could not sign out: ${error.message}`);
  }

  revalidatePath("/", "layout");
  redirect("/login");
}