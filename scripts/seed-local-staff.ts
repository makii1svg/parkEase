import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../lib/database.types";

type StaffRole = "admin" | "attendant";

type StaffAccount = {
  email: string;
  fullName: string;
  password: string;
  role: StaffRole;
};

type LocalSupabaseClient = SupabaseClient<Database>;

function requiredEnvironmentValue(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

async function ensureStaffAccount(
  account: StaffAccount,
  supabase: LocalSupabaseClient,
): Promise<void> {
  const { data: existingProfile, error: profileLookupError } = await supabase
    .from("profiles")
    .select("user_id")
    .eq("email", account.email)
    .maybeSingle();

  if (profileLookupError) {
    throw new Error(
      `Could not look up ${account.role} profile: ${profileLookupError.message}`,
    );
  }

  let userId = existingProfile?.user_id;

  if (!userId) {
    const { data, error } = await supabase.auth.admin.createUser({
      email: account.email,
      password: account.password,
      email_confirm: true,
      user_metadata: { full_name: account.fullName },
    });

    if (error) {
      throw new Error(`Could not create ${account.role} account: ${error.message}`);
    }

    userId = data.user.id;
  }

  const { error: roleUpdateError } = await supabase
    .from("profiles")
    .update({ role: account.role })
    .eq("user_id", userId);

  if (roleUpdateError) {
    throw new Error(
      `Could not assign ${account.role} role: ${roleUpdateError.message}`,
    );
  }

  console.log(`Local ${account.role} account ready: ${account.email}`);
}

async function main(): Promise<void> {
  const supabaseUrl = requiredEnvironmentValue("NEXT_PUBLIC_SUPABASE_URL");
  const serviceRoleKey = requiredEnvironmentValue("SUPABASE_SERVICE_ROLE_KEY");
  const url = new URL(supabaseUrl);
  const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

  if (!localHosts.has(url.hostname)) {
    throw new Error(
      "Staff seeding is local-only. Set NEXT_PUBLIC_SUPABASE_URL to a local Supabase URL.",
    );
  }

  const accounts: StaffAccount[] = [
    {
      email: requiredEnvironmentValue("PARKWISE_ADMIN_EMAIL").toLowerCase(),
      fullName: "Local Parkwise Admin",
      password: requiredEnvironmentValue("PARKWISE_ADMIN_PASSWORD"),
      role: "admin",
    },
    {
      email: requiredEnvironmentValue("PARKWISE_ATTENDANT_EMAIL").toLowerCase(),
      fullName: "Local Parkwise Attendant",
      password: requiredEnvironmentValue("PARKWISE_ATTENDANT_PASSWORD"),
      role: "attendant",
    },
  ];

  if (accounts[0].email.toLowerCase() === accounts[1].email.toLowerCase()) {
    throw new Error("Admin and attendant accounts must use different email addresses.");
  }

  for (const account of accounts) {
    if (account.password.length < 12) {
      throw new Error(`${account.role} password must be at least 12 characters.`);
    }
  }

  const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  for (const account of accounts) {
    await ensureStaffAccount(account, supabase);
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown seeding error";
  console.error(message);
  process.exitCode = 1;
});
