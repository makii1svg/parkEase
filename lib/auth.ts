import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import type { Database, UserRole } from "./database.types";
import { createClient } from "./supabase/server";
import { isStaleSessionError } from "./supabase/errors";

export type AuthProfile = Pick<
  Database["public"]["Tables"]["profiles"]["Row"],
  "user_id" | "email" | "full_name" | "last_name" | "middle_name" | "first_name" | "role"
>;

export async function getProfileForUser(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<AuthProfile> {
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("user_id, email, full_name, last_name, middle_name, first_name, role")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Could not load the signed-in user's profile: ${error.message}`);
  }

  if (!profile) {
    throw new Error("The signed-in user does not have a PARKWISE profile.");
  }

  return profile;
}

export async function getCurrentProfile(): Promise<AuthProfile | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (
    error
    && error.name !== "AuthSessionMissingError"
    && !isStaleSessionError(error)
  ) {
    throw new Error(`Could not verify the current session: ${error.message}`);
  }

  if (error || !data.user) {
    return null;
  }

  return getProfileForUser(supabase, data.user.id);
}

export async function requireRole(role: UserRole): Promise<AuthProfile> {
  const profile = await getCurrentProfile();

  if (!profile) {
    redirect("/login");
  }

  if (profile.role !== role) {
    redirect("/unauthorized");
  }

  return profile;
}

export function getRoleHomePath(role: UserRole): string {
  switch (role) {
    case "admin":
      return "/admin";
    case "attendant":
      return "/attendant";
    case "customer":
      return "/customer";
  }
}
