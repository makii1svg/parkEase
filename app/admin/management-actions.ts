"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "../../lib/auth";
import { recordActivity } from "../../lib/admin-activity";
import type { ManagementActionState } from "../../lib/management-action-state";
import { buildFullName, namePartsSchema } from "../../lib/name-parts";
import { createAdminClient } from "../../lib/supabase/admin";
import { createClient } from "../../lib/supabase/server";

const rateSchema = z.object({
  locationId: z.uuid("Invalid location."),
  vehicleType: z.enum(["car", "motorcycle"]),
  ratePhp: z
    .string()
    .trim()
    .regex(/^\d{1,8}(?:\.\d{1,2})?$/, "Enter a PHP rate with up to 2 decimals.")
    .transform(Number),
});

const nullableInteger = z
  .string()
  .trim()
  .transform((value) => (value === "" ? null : Number(value)))
  .refine(
    (value) => value === null || (Number.isSafeInteger(value) && value >= 0),
    "Enter a whole number or leave this setting blank.",
  );

const settingsSchema = z.object({
  reservationGracePeriodMinutes: z
    .string()
    .trim()
    .regex(/^\d+$/, "Enter a whole number.")
    .transform(Number)
    .pipe(z.number().int().min(0)),
  bookingWindowDays: nullableInteger.pipe(
    z.number().int().min(1).nullable(),
  ),
  earlyArrivalAllowanceMinutes: nullableInteger.pipe(
    z.number().int().min(0).nullable(),
  ),
  cancellationCutoffMinutes: nullableInteger.pipe(
    z.number().int().min(0).nullable(),
  ),
  slotLimit: z
    .string()
    .trim()
    .regex(/^\d+$/, "Enter a whole number.")
    .transform(Number)
    .pipe(z.number().int().min(1).max(20)),
});

const attendantSchema = z.object({
  ...namePartsSchema.shape,
  email: z.email("Enter a valid email address.").trim().toLowerCase(),
  password: z
    .string()
    .min(12, "Password must be at least 12 characters.")
    .max(128),
});

const cancelReservationSchema = z.object({
  reservationId: z.uuid("Invalid reservation."),
  reason: z
    .string()
    .trim()
    .min(1, "Enter a cancellation reason.")
    .max(500),
});

const voidPaymentSchema = z.object({
  paymentId: z.uuid("Invalid payment."),
  reason: z.string().trim().min(1, "Enter a void reason.").max(500),
});

const replacementPaymentSchema = z.object({
  voidedPaymentId: z.uuid("Invalid payment."),
  method: z.enum(["cash", "manual_card", "other"]),
  reference: z.string().trim().max(255),
});

function firstIssueMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Check the information and try again.";
}

function showActionResult(
  state: ManagementActionState,
  message: string,
  status: "success" | "error",
): ManagementActionState {
  return { ...state, status, message };
}

export async function saveVehicleRateAction(
  previousState: ManagementActionState,
  formData: FormData,
): Promise<ManagementActionState> {
  await requireRole("admin");

  const parsed = rateSchema.safeParse({
    locationId: formData.get("locationId"),
    vehicleType: formData.get("vehicleType"),
    ratePhp: formData.get("ratePhp"),
  });

  if (!parsed.success) {
    return showActionResult(previousState, firstIssueMessage(parsed.error), "error");
  }

  const supabase = await createClient();
  const [{ data: locationContext, error: locationContextError }, {
    data: currentRate,
    error: currentRateError,
  }] = await Promise.all([
    supabase
      .from("locations")
      .select("name")
      .eq("id", parsed.data.locationId)
      .maybeSingle(),
    supabase
      .from("location_vehicle_rates")
      .select("rate_php")
      .eq("location_id", parsed.data.locationId)
      .eq("vehicle_type", parsed.data.vehicleType)
      .maybeSingle(),
  ]);

  if (locationContextError || !locationContext) {
    return showActionResult(
      previousState,
      `Could not load the location: ${locationContextError?.message ?? "Location not found."}`,
      "error",
    );
  }
  if (currentRateError) {
    return showActionResult(
      previousState,
      `Could not load the current rate: ${currentRateError.message}`,
      "error",
    );
  }

  const { error } = await supabase.rpc("set_location_vehicle_rate", {
    p_location_id: parsed.data.locationId,
    p_vehicle_type: parsed.data.vehicleType,
    p_rate_php: parsed.data.ratePhp,
  });

  if (error) {
    console.error("Vehicle rate update failed:", error.code, error.message);
    return showActionResult(
      previousState,
      `Could not save the rate: ${error.message}`,
      "error",
    );
  }

  try {
    await recordActivity(supabase, {
      action: "vehicle_rate.updated",
      actionType: "settings",
      entityType: "location",
      entityId: parsed.data.locationId,
      relatedRecords: {
        locationName: locationContext.name,
        vehicleType:
          parsed.data.vehicleType === "car" ? "Car" : "Motorcycle",
      },
      oldValues: { ratePhp: currentRate?.rate_php ?? null },
      newValues: { ratePhp: parsed.data.ratePhp },
    });
  } catch (error) {
    return showActionResult(
      previousState,
      error instanceof Error
        ? `Rate saved, but activity logging failed: ${error.message}`
        : "Rate saved, but activity logging failed.",
      "error",
    );
  }

  revalidatePath("/admin");
  revalidatePath("/admin/rates");
  revalidatePath("/customer");
  return showActionResult(previousState, "Vehicle rate saved.", "success");
}

export async function saveParkingSettingsAction(
  previousState: ManagementActionState,
  formData: FormData,
): Promise<ManagementActionState> {
  await requireRole("admin");

  const parsed = settingsSchema.safeParse({
    reservationGracePeriodMinutes: formData.get(
      "reservationGracePeriodMinutes",
    ),
    bookingWindowDays: formData.get("bookingWindowDays"),
    earlyArrivalAllowanceMinutes: formData.get(
      "earlyArrivalAllowanceMinutes",
    ),
    cancellationCutoffMinutes: formData.get("cancellationCutoffMinutes"),
    slotLimit: formData.get("slotLimit"),
  });

  if (!parsed.success) {
    return showActionResult(previousState, firstIssueMessage(parsed.error), "error");
  }

  const supabase = await createClient();
  const { data: currentSettings, error: currentSettingsError } =
    await supabase
      .from("parking_settings")
      .select("*")
      .eq("id", true)
      .maybeSingle();

  if (currentSettingsError || !currentSettings) {
    return showActionResult(
      previousState,
      `Could not load current settings: ${currentSettingsError?.message ?? "Settings not found."}`,
      "error",
    );
  }

  const { error } = await supabase.rpc("update_parking_settings", {
    p_reservation_grace_period_minutes:
      parsed.data.reservationGracePeriodMinutes,
    p_booking_window_days: parsed.data.bookingWindowDays,
    p_early_arrival_allowance_minutes:
      parsed.data.earlyArrivalAllowanceMinutes,
    p_cancellation_cutoff_minutes: parsed.data.cancellationCutoffMinutes,
    p_slot_limit: parsed.data.slotLimit,
  });

  if (error) {
    console.error("Parking settings update failed:", error.code, error.message);
    return showActionResult(
      previousState,
      `Could not save settings: ${error.message}`,
      "error",
    );
  }

  try {
    await recordActivity(supabase, {
      action: "parking_settings.updated",
      actionType: "settings",
      entityType: "setting",
      entityId: null,
      relatedRecords: {},
      oldValues: {
        reservationGracePeriodMinutes:
          currentSettings.reservation_grace_period_minutes,
        bookingWindowDays: currentSettings.booking_window_days,
        earlyArrivalAllowanceMinutes:
          currentSettings.early_arrival_allowance_minutes,
        cancellationCutoffMinutes:
          currentSettings.cancellation_cutoff_minutes,
        slotLimit: currentSettings.slot_limit,
      },
      newValues: {
        reservationGracePeriodMinutes:
          parsed.data.reservationGracePeriodMinutes,
        bookingWindowDays: parsed.data.bookingWindowDays,
        earlyArrivalAllowanceMinutes:
          parsed.data.earlyArrivalAllowanceMinutes,
        cancellationCutoffMinutes:
          parsed.data.cancellationCutoffMinutes,
        slotLimit: parsed.data.slotLimit,
      },
    });
  } catch (error) {
    return showActionResult(
      previousState,
      error instanceof Error
        ? `Settings saved, but activity logging failed: ${error.message}`
        : "Settings saved, but activity logging failed.",
      "error",
    );
  }

  revalidatePath("/admin/settings");
  return showActionResult(previousState, "Parking settings saved.", "success");
}

export async function createAttendantAction(
  previousState: ManagementActionState,
  formData: FormData,
): Promise<ManagementActionState> {
  await requireRole("admin");

  const parsed = attendantSchema.safeParse({
    lastName: formData.get("lastName"),
    middleName: formData.get("middleName") ?? "",
    firstName: formData.get("firstName"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return showActionResult(previousState, firstIssueMessage(parsed.error), "error");
  }

  const fullName = buildFullName(parsed.data);
  const adminSupabase = createAdminClient();
  const { data: createdUser, error: createError } =
    await adminSupabase.auth.admin.createUser({
      email: parsed.data.email,
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        last_name: parsed.data.lastName,
        middle_name: parsed.data.middleName,
        first_name: parsed.data.firstName,
      },
    });

  if (createError) {
    console.error("Attendant account creation failed:", createError.message);
    return showActionResult(
      previousState,
      `Could not create the attendant: ${createError.message}`,
      "error",
    );
  }

  const { error: roleError } = await adminSupabase
    .from("profiles")
    .update({
      role: "attendant",
      full_name: fullName,
      last_name: parsed.data.lastName,
      middle_name: parsed.data.middleName,
      first_name: parsed.data.firstName,
    })
    .eq("user_id", createdUser.user.id);

  if (roleError) {
    const { error: deleteError } =
      await adminSupabase.auth.admin.deleteUser(createdUser.user.id);
    const cleanupMessage = deleteError
      ? ` Cleanup also failed: ${deleteError.message}`
      : "";
    return showActionResult(
      previousState,
      `The attendant profile could not be assigned: ${roleError.message}.${cleanupMessage}`,
      "error",
    );
  }

  const supabase = await createClient();
  try {
    await recordActivity(supabase, {
      action: "attendant.created",
      actionType: "account",
      entityType: "profile",
      entityId: createdUser.user.id,
      relatedRecords: {
        personName: fullName,
        email: parsed.data.email,
      },
      oldValues: {},
      newValues: { role: "attendant" },
    });
  } catch (error) {
    return showActionResult(
      previousState,
      error instanceof Error
        ? `Attendant created, but activity logging failed: ${error.message}`
        : "Attendant created, but activity logging failed.",
      "error",
    );
  }

  revalidatePath("/admin/users");
  revalidatePath("/admin/activity");
  revalidatePath("/admin/logs");
  return showActionResult(previousState, "Attendant account created.", "success");
}

export async function cancelReservationByAdminAction(
  previousState: ManagementActionState,
  formData: FormData,
): Promise<ManagementActionState> {
  await requireRole("admin");

  const parsed = cancelReservationSchema.safeParse({
    reservationId: formData.get("reservationId"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) {
    return showActionResult(previousState, firstIssueMessage(parsed.error), "error");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_reservation_by_admin", {
    p_reservation_id: parsed.data.reservationId,
    p_reason: parsed.data.reason,
  });

  if (error) {
    console.error("Admin reservation cancellation failed:", error.code, error.message);
    return showActionResult(
      previousState,
      `Could not cancel the reservation: ${error.message}`,
      "error",
    );
  }

  revalidatePath("/admin/reservations");
  revalidatePath("/admin/sessions");
  revalidatePath("/admin/activity");
  revalidatePath("/admin/logs");
  revalidatePath("/customer");
  revalidatePath("/customer/reservations");
  return showActionResult(previousState, "Reservation cancelled.", "success");
}

export async function voidPaymentAction(
  previousState: ManagementActionState,
  formData: FormData,
): Promise<ManagementActionState> {
  await requireRole("admin");

  const parsed = voidPaymentSchema.safeParse({
    paymentId: formData.get("paymentId"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) {
    return showActionResult(previousState, firstIssueMessage(parsed.error), "error");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("void_payment", {
    p_payment_id: parsed.data.paymentId,
    p_reason: parsed.data.reason,
  });

  if (error) {
    console.error("Payment void failed:", error.code, error.message);
    return showActionResult(
      previousState,
      `Could not void the payment: ${error.message}`,
      "error",
    );
  }

  revalidatePath("/admin/payments");
  revalidatePath("/admin/activity");
  revalidatePath("/admin/logs");
  return showActionResult(previousState, "Payment voided.", "success");
}

export async function replaceVoidedPaymentAction(
  previousState: ManagementActionState,
  formData: FormData,
): Promise<ManagementActionState> {
  await requireRole("admin");

  const parsed = replacementPaymentSchema.safeParse({
    voidedPaymentId: formData.get("voidedPaymentId"),
    method: formData.get("method"),
    reference: formData.get("reference") ?? "",
  });
  if (!parsed.success) {
    return showActionResult(previousState, firstIssueMessage(parsed.error), "error");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("record_replacement_payment", {
    p_voided_payment_id: parsed.data.voidedPaymentId,
    p_method: parsed.data.method,
    p_reference: parsed.data.reference || null,
  });

  if (error) {
    console.error("Replacement payment failed:", error.code, error.message);
    return showActionResult(
      previousState,
      `Could not record the replacement: ${error.message}`,
      "error",
    );
  }

  revalidatePath("/admin/payments");
  revalidatePath("/admin/activity");
  revalidatePath("/admin/logs");
  return showActionResult(
    previousState,
    "Replacement payment recorded.",
    "success",
  );
}
