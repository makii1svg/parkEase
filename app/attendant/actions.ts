"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "../../lib/auth";
import {
  getPlateForCode,
  recordActivity,
} from "../../lib/admin-activity";
import type { AttendantActionState } from "../../lib/attendant-action-state";
import { createClient } from "../../lib/supabase/server";

const codeSchema = z.object({
  reservationCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^PW-[A-F0-9]{24}$|^PWV-[A-F0-9]{32}$/,
      "Enter a valid reservation or vehicle code.",
    ),
});

const entrySchema = codeSchema.extend({
  pwdVerified: z.boolean(),
});

const walkInSchema = z.object({
  vehicleCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^PWV-[A-F0-9]{32}$/, "Enter a valid vehicle code."),
  locationId: z.uuid(),
  slotId: z.uuid(),
  pwdVerified: z.boolean(),
});

const paymentSchema = codeSchema.extend({
  method: z.enum(["cash", "manual_card", "other"]),
  reference: z.string().trim().max(255, "Reference must be 255 characters or fewer."),
});

const checkoutSchema = paymentSchema;

function firstIssueMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Check the reservation details and try again.";
}

function operationErrorMessage(
  message: string,
  operation: "entry" | "exit" | "payment",
): string {
  const normalizedMessage = message.toLowerCase();

  if (
    normalizedMessage.includes("reservation not found") ||
    normalizedMessage.includes("invalid reservation code")
  ) {
    return "Reservation code not found. Check the code and try again.";
  }

  if (
    operation === "entry" &&
    normalizedMessage.includes("already been used")
  ) {
    return "This entry QR has already been used or the reservation is no longer valid.";
  }

  if (
    operation === "exit" &&
    normalizedMessage.includes("only valid for an occupied reservation")
  ) {
    return "Exit can only be recorded after entry. Repeated exits are not allowed.";
  }

  if (
    operation === "payment" &&
    normalizedMessage.includes("only valid after a reservation exits")
  ) {
    return "Payment can only be recorded after the attendant confirms exit.";
  }

  if (
    operation === "payment" &&
    normalizedMessage.includes("already been recorded")
  ) {
    return "Payment has already been recorded for this reservation.";
  }

  return `Could not record ${operation}. Verify the reservation status and try again.`;
}

function invalidateParkingViews(): void {
  revalidatePath("/attendant");
  revalidatePath("/attendant/scan");
  revalidatePath("/attendant/check-in");
  revalidatePath("/attendant/check-out");
  revalidatePath("/attendant/payments");
  revalidatePath("/admin/logs");
  revalidatePath("/customer");
  revalidatePath("/customer/reservations");
}

export async function confirmEntryAction(
  _previousState: AttendantActionState,
  formData: FormData,
): Promise<AttendantActionState> {
  await requireRole("attendant");

  const parsed = entrySchema.safeParse({
    reservationCode: formData.get("reservationCode"),
    pwdVerified: formData.get("pwdVerified") === "on",
  });
  if (!parsed.success) {
    return { status: "error", message: firstIssueMessage(parsed.error) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("confirm_reservation_entry", {
    p_reservation_code: parsed.data.reservationCode,
    p_pwd_verified: parsed.data.pwdVerified,
  });

  if (error) {
    console.error("Entry confirmation failed:", error.code, error.message);
    return {
      status: "error",
      message: operationErrorMessage(error.message, "entry"),
    };
  }

  const entry = data[0];
  if (!entry) {
    throw new Error("The entry function returned no confirmation.");
  }

  if (entry.created_expired) {
    invalidateParkingViews();
    return {
      status: "error",
      message: "This reservation expired without entry. Ask the customer to make a new reservation.",
    };
  }

  if (!entry.created_entry_at) {
    throw new Error("The entry function returned no entry timestamp.");
  }

  const plate = await getPlateForCode(supabase, parsed.data.reservationCode);
  await recordActivity(supabase, {
    action: "entry.confirmed",
    actionType: "check-in",
    entityType: "reservation",
    entityId: entry.created_id,
    relatedRecords: {
      plate,
      slotCode: entry.created_slot_code,
      locationName: entry.created_location_name,
    },
    oldValues: { status: "reserved" },
    newValues: {
      status: "occupied",
      entryAt: entry.created_entry_at,
    },
  });

  invalidateParkingViews();
  return {
    status: "success",
    message: "Entry confirmed. The slot is now occupied.",
    receipt: {
      operation: "entry",
      reservationCode: entry.created_code,
      locationName: entry.created_location_name,
      slotCode: entry.created_slot_code,
      occurredAt: entry.created_entry_at,
    },
  };
}

export async function checkInWalkInAction(
  _previousState: AttendantActionState,
  formData: FormData,
): Promise<AttendantActionState> {
  await requireRole("attendant");

  const parsed = walkInSchema.safeParse({
    vehicleCode: formData.get("vehicleCode"),
    locationId: formData.get("locationId"),
    slotId: formData.get("slotId"),
    pwdVerified: formData.get("pwdVerified") === "on",
  });
  if (!parsed.success) {
    return { status: "error", message: firstIssueMessage(parsed.error) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("check_in_walk_in", {
    p_vehicle_code: parsed.data.vehicleCode,
    p_location_id: parsed.data.locationId,
    p_slot_id: parsed.data.slotId,
    p_pwd_verified: parsed.data.pwdVerified,
  });

  if (error) {
    console.error("Walk-in check-in failed:", error.code, error.message);
    return {
      status: "error",
      message: operationErrorMessage(error.message, "entry"),
    };
  }

  const entry = data[0];
  if (!entry || !entry.created_entry_at) {
    throw new Error("The walk-in check-in function returned no confirmation.");
  }

  const plate = await getPlateForCode(supabase, parsed.data.vehicleCode);
  await recordActivity(supabase, {
    action: "entry.walk_in_confirmed",
    actionType: "check-in",
    entityType: "reservation",
    entityId: entry.created_id,
    relatedRecords: {
      plate,
      slotCode: entry.created_slot_code,
      locationName: entry.created_location_name,
    },
    oldValues: {},
    newValues: {
      status: "occupied",
      entryAt: entry.created_entry_at,
    },
  });

  invalidateParkingViews();
  return {
    status: "success",
    message: "Walk-in entry confirmed. The slot is now occupied.",
    receipt: {
      operation: "entry",
      reservationCode: entry.created_code,
      locationName: entry.created_location_name,
      slotCode: entry.created_slot_code,
      occurredAt: entry.created_entry_at,
    },
  };
}

export async function completeCheckoutAction(
  _previousState: AttendantActionState,
  formData: FormData,
): Promise<AttendantActionState> {
  await requireRole("attendant");

  const parsed = checkoutSchema.safeParse({
    reservationCode: formData.get("reservationCode"),
    method: formData.get("method"),
    reference: formData.get("reference") ?? "",
  });
  if (!parsed.success) {
    return { status: "error", message: firstIssueMessage(parsed.error) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc(
    "complete_reservation_checkout",
    {
      p_reservation_code: parsed.data.reservationCode,
      p_method: parsed.data.method,
      p_reference: parsed.data.reference || null,
    },
  );

  if (error) {
    console.error("Checkout failed:", error.code, error.message);
    return {
      status: "error",
      message: operationErrorMessage(error.message, "payment"),
    };
  }

  const checkout = data[0];
  if (!checkout) {
    throw new Error("The checkout function returned no receipt.");
  }

  const plate = await getPlateForCode(
    supabase,
    parsed.data.reservationCode,
  );
  await recordActivity(supabase, {
    action: "checkout.completed",
    actionType: "check-out",
    entityType: "payment",
    entityId: checkout.created_payment_id,
    relatedRecords: {
      plate,
      slotCode: checkout.created_slot_code,
      locationName: checkout.created_location_name,
    },
    oldValues: { status: "occupied" },
    newValues: {
      status: "completed",
      exitAt: checkout.created_exit_at,
    },
  });
  await recordActivity(supabase, {
    action: "payment.recorded",
    actionType: "payment",
    entityType: "payment",
    entityId: checkout.created_payment_id,
    relatedRecords: {
      plate,
      slotCode: checkout.created_slot_code,
      locationName: checkout.created_location_name,
      method: checkout.created_method,
    },
    oldValues: {},
    newValues: {
      amountPhp: checkout.created_amount_php,
      paidAt: checkout.created_paid_at,
    },
  });

  invalidateParkingViews();
  return {
    status: "success",
    message: "Checkout complete. Payment recorded and the slot is available.",
    receipt: {
      operation: "payment",
      reservationCode: checkout.created_code,
      locationName: checkout.created_location_name,
      slotCode: checkout.created_slot_code,
      occurredAt: checkout.created_paid_at,
      amountPhp: checkout.created_amount_php,
      method: checkout.created_method,
      entryAt: checkout.created_entry_at,
      exitAt: checkout.created_exit_at,
      paymentId: checkout.created_payment_id,
      reference: parsed.data.reference || undefined,
    },
  };
}

export async function confirmExitAction(
  _previousState: AttendantActionState,
  formData: FormData,
): Promise<AttendantActionState> {
  await requireRole("attendant");

  const parsed = codeSchema.safeParse({
    reservationCode: formData.get("reservationCode"),
  });
  if (!parsed.success) {
    return { status: "error", message: firstIssueMessage(parsed.error) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("confirm_reservation_exit", {
    p_reservation_code: parsed.data.reservationCode,
  });

  if (error) {
    console.error("Exit confirmation failed:", error.code, error.message);
    return {
      status: "error",
      message: operationErrorMessage(error.message, "exit"),
    };
  }

  const exit = data[0];
  if (!exit) {
    throw new Error("The exit function returned no confirmation.");
  }

  const plate = await getPlateForCode(supabase, parsed.data.reservationCode);
  await recordActivity(supabase, {
    action: "exit.confirmed",
    actionType: "check-out",
    entityType: "reservation",
    entityId: exit.created_id,
    relatedRecords: {
      plate,
      slotCode: exit.created_slot_code,
      locationName: exit.created_location_name,
    },
    oldValues: { status: "occupied" },
    newValues: {
      status: "awaiting_payment",
      exitAt: exit.created_exit_at,
      feePhp: exit.created_fee_php,
    },
  });

  invalidateParkingViews();
  return {
    status: "success",
    message: "Exit confirmed. Collect the displayed fee before releasing the slot.",
    receipt: {
      operation: "exit",
      reservationCode: exit.created_code,
      locationName: exit.created_location_name,
      slotCode: exit.created_slot_code,
      occurredAt: exit.created_exit_at,
      amountPhp: exit.created_fee_php,
    },
  };
}

export async function recordManualPaymentAction(
  _previousState: AttendantActionState,
  formData: FormData,
): Promise<AttendantActionState> {
  await requireRole("attendant");

  const parsed = paymentSchema.safeParse({
    reservationCode: formData.get("reservationCode"),
    method: formData.get("method"),
    reference: formData.get("reference") ?? "",
  });
  if (!parsed.success) {
    return { status: "error", message: firstIssueMessage(parsed.error) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_manual_payment", {
    p_reservation_code: parsed.data.reservationCode,
    p_method: parsed.data.method,
    p_reference: parsed.data.reference || null,
  });

  if (error) {
    console.error("Manual payment recording failed:", error.code, error.message);
    return {
      status: "error",
      message: operationErrorMessage(error.message, "payment"),
    };
  }

  const payment = data[0];
  if (!payment) {
    throw new Error("The payment function returned no receipt.");
  }

  const plate = await getPlateForCode(supabase, parsed.data.reservationCode);
  await recordActivity(supabase, {
    action: "payment.recorded",
    actionType: "payment",
    entityType: "payment",
    entityId: payment.created_payment_id,
    relatedRecords: {
      plate,
      slotCode: payment.created_slot_code,
      locationName: payment.created_location_name,
      method: payment.created_method,
    },
    oldValues: {},
    newValues: {
      amountPhp: payment.created_amount_php,
      paidAt: payment.created_paid_at,
    },
  });

  invalidateParkingViews();
  return {
    status: "success",
    message: "Payment recorded. The parking slot is now available.",
    receipt: {
      operation: "payment",
      reservationCode: payment.created_code,
      locationName: payment.created_location_name,
      slotCode: payment.created_slot_code,
      occurredAt: payment.created_paid_at,
      amountPhp: payment.created_amount_php,
      method: payment.created_method,
    },
  };
}
