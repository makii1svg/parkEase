"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "../../lib/auth";
import {
  getReservationRelatedRecords,
  recordActivity,
} from "../../lib/admin-activity";
import type { ReservationActionState } from "../../lib/reservation-action-state";
import { createClient } from "../../lib/supabase/server";

const slotSchema = z.object({
  slotId: z.uuid(),
  vehicleId: z.uuid("Choose a vehicle for this reservation."),
});

const reservationSchema = z.object({
  reservationId: z.uuid(),
});

const scheduledReservationSchema = z.object({
  slotId: z.uuid(),
  vehicleId: z.uuid(),
  startAt: z.string().min(1, "Enter a start time."),
  endAt: z.string().min(1, "Enter an end time."),
});

const unifiedReservationSchema = z.object({
  slotId: z.uuid("Choose an available slot."),
  vehicleId: z.uuid("Choose a vehicle for this reservation."),
  mode: z.enum(["now", "scheduled"], { error: "Choose when you want to park." }),
  startAt: z.string().optional(),
  endAt: z.string().min(1, "Choose an end time."),
});

function firstIssueMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Check the reservation and try again.";
}

function reservationErrorMessage(
  message: string,
  fallbackMessage = "The reservation could not be completed. Please try again.",
): string {
  const normalizedMessage = message.toLowerCase();

  if (normalizedMessage.includes("location closes at")) {
    return message;
  }

  if (normalizedMessage.includes("location operating hours")) {
    return "Choose a time within this location's operating hours.";
  }

  if (normalizedMessage.includes("choose a future end time")) {
    return "Choose a future end time.";
  }

  if (normalizedMessage.includes("choose a future start time")) {
    return "Choose a future start time.";
  }

  if (normalizedMessage.includes("valid start time")) {
    return "Choose a future start time.";
  }

  if (normalizedMessage.includes("scheduled booking is not available")) {
    return "This location is not accepting reservations right now.";
  }

  if (normalizedMessage.includes("outside the booking window")) {
    return "Choose a start time within the booking window.";
  }

  if (normalizedMessage.includes("booking window has not been configured")) {
    return "Bookings are not available because the booking window is not configured.";
  }

  if (normalizedMessage.includes("already booked for the selected time")) {
    return "This slot is already booked for that time.";
  }

  if (normalizedMessage.includes("vehicle already has an active reservation")) {
    return "This vehicle already has an active reservation.";
  }

  if (normalizedMessage.includes("already have an active reservation")) {
    return "You already have an active reservation. View it in My reservations.";
  }

  if (
    normalizedMessage.includes("slot already has an active reservation") ||
    normalizedMessage.includes("slot is not available")
  ) {
    return "This slot is no longer available. Choose another slot.";
  }

  if (
    normalizedMessage.includes("vehicle is required") ||
    normalizedMessage.includes("vehicle not found")
  ) {
    return "Choose one of your registered vehicles before reserving this slot.";
  }

  if (normalizedMessage.includes("rate has not been configured")) {
    return "A parking rate is not available for this vehicle type at this location.";
  }

  if (normalizedMessage.includes("only reservations that have not entered")) {
    return "This reservation can no longer be cancelled.";
  }

  return fallbackMessage;
}

export async function createUnifiedReservationAction(
  _previousState: ReservationActionState,
  formData: FormData,
): Promise<ReservationActionState> {
  await requireRole("customer");

  const mode = formData.get("mode");
  const parsed = unifiedReservationSchema.safeParse({
    slotId: formData.get("slotId") ?? "",
    vehicleId: formData.get("vehicleId") ?? "",
    mode,
    startAt: mode === "now" ? "" : formData.get("startAt") ?? "",
    endAt: formData.get("endAt") ?? "",
  });

  if (!parsed.success) {
    return { status: "error", message: firstIssueMessage(parsed.error) };
  }

  const startAt = parsed.data.mode === "scheduled" && parsed.data.startAt
    ? new Date(`${parsed.data.startAt}:00+08:00`)
    : null;
  const endAt = new Date(`${parsed.data.endAt}:00+08:00`);

  if (
    Number.isNaN(endAt.getTime())
    || (startAt !== null && Number.isNaN(startAt.getTime()))
  ) {
    return {
      status: "error",
      message: "Choose a valid end time.",
    };
  }

  if (parsed.data.mode === "scheduled" && startAt === null) {
    return { status: "error", message: "Choose a start time." };
  }

  if (startAt !== null && startAt <= new Date()) {
    return { status: "error", message: "Choose a future start time." };
  }

  if (endAt <= new Date()) {
    return { status: "error", message: "Choose a future end time." };
  }

  if (startAt !== null && startAt >= endAt) {
    return {
      status: "error",
      message: "Choose an end time after the start time.",
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_unified_reservation", {
    p_slot_id: parsed.data.slotId,
    p_vehicle_id: parsed.data.vehicleId,
    p_start_at: startAt?.toISOString() ?? null,
    p_end_at: endAt.toISOString(),
    p_start_now: parsed.data.mode === "now",
  });

  if (error) {
    console.error("Unified reservation creation failed:", error.code, error.message);
    return {
      status: "error",
      message:
        error.code === "23505"
        && error.message.includes("reservations_one_active_per_vehicle")
          ? "This vehicle already has an active reservation."
          : reservationErrorMessage(error.message, error.message),
    };
  }

  const reservation = data[0];
  if (!reservation) {
    throw new Error("The reservation function returned no confirmation.");
  }

  const relatedRecords = await getReservationRelatedRecords(
    supabase,
    reservation.created_id,
  );
  await recordActivity(supabase, {
    action: "reservation.created",
    actionType: "reservation",
    entityType: "reservation",
    entityId: reservation.created_id,
    relatedRecords,
    oldValues: {},
    newValues: {
      status: "reserved",
      reservedAt: reservation.created_reserved_at,
      startAt: reservation.created_start_at,
      endAt: reservation.created_end_at,
    },
  });

  revalidatePath("/customer");
  revalidatePath("/customer/locations");
  revalidatePath("/customer/reservations");
  revalidatePath("/admin/logs");

  return {
    status: "success",
    message: "Slot reserved. Keep this QR code for entry.",
    reservation: {
      id: reservation.created_id,
      code: reservation.created_code,
      reservedAt: reservation.created_reserved_at,
      locationName: reservation.created_location_name,
      slotCode: reservation.created_slot_code,
      hourlyRatePhp: reservation.created_hourly_rate_php,
    },
  };
}

export async function createReservationAction(
  _previousState: ReservationActionState,
  formData: FormData,
): Promise<ReservationActionState> {
  await requireRole("customer");

  const parsed = slotSchema.safeParse({
    slotId: formData.get("slotId"),
    vehicleId: formData.get("vehicleId"),
  });
  if (!parsed.success) {
    return { status: "error", message: firstIssueMessage(parsed.error) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_reservation", {
    p_slot_id: parsed.data.slotId,
    p_vehicle_id: parsed.data.vehicleId,
  });

  if (error) {
    console.error("Reservation creation failed:", error.code, error.message);
    return {
      status: "error",
      message: reservationErrorMessage(error.message),
    };
  }

  const reservation = data[0];
  if (!reservation) {
    throw new Error("The reservation function returned no confirmation.");
  }

  await recordActivity(supabase, {
    action: "reservation.created",
    actionType: "reservation",
    entityType: "reservation",
    entityId: reservation.created_id,
    relatedRecords: {
      slotCode: reservation.created_slot_code,
      locationName: reservation.created_location_name,
    },
    oldValues: {},
    newValues: {
      status: "reserved",
      reservedAt: reservation.created_reserved_at,
    },
  });

  revalidatePath("/customer");
  revalidatePath("/customer/reservations");
  revalidatePath("/admin/logs");

  return {
    status: "success",
    message: "Slot reserved. Keep this QR code for entry.",
    reservation: {
      id: reservation.created_id,
      code: reservation.created_code,
      reservedAt: reservation.created_reserved_at,
      locationName: reservation.created_location_name,
      slotCode: reservation.created_slot_code,
      hourlyRatePhp: reservation.created_hourly_rate_php,
    },
  };
}

export async function createScheduledReservationAction(
  _previousState: ReservationActionState,
  formData: FormData,
): Promise<ReservationActionState> {
  await requireRole("customer");

  const parsed = scheduledReservationSchema.safeParse({
    slotId: formData.get("slotId"),
    vehicleId: formData.get("vehicleId"),
    startAt: formData.get("startAt"),
    endAt: formData.get("endAt"),
  });

  if (!parsed.success) {
    return { status: "error", message: firstIssueMessage(parsed.error) };
  }

  const startAt = new Date(`${parsed.data.startAt}:00+08:00`);
  const endAt = new Date(`${parsed.data.endAt}:00+08:00`);

  if (
    Number.isNaN(startAt.getTime())
    || Number.isNaN(endAt.getTime())
    || startAt >= endAt
  ) {
    return {
      status: "error",
      message: "Enter a valid start time before the end time.",
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_scheduled_reservation", {
    p_slot_id: parsed.data.slotId,
    p_vehicle_id: parsed.data.vehicleId,
    p_start_at: startAt.toISOString(),
    p_end_at: endAt.toISOString(),
  });

  if (error) {
    console.error("Scheduled reservation creation failed:", error.code, error.message);
    return {
      status: "error",
      message: error.message.includes("Scheduled booking")
        ? "Scheduled booking is not available until this location is configured."
        : error.message,
    };
  }

  const reservation = data[0];
  if (!reservation) {
    throw new Error("The scheduled reservation function returned no confirmation.");
  }

  const relatedRecords = await getReservationRelatedRecords(
    supabase,
    reservation.created_id,
  );
  await recordActivity(supabase, {
    action: "reservation.created",
    actionType: "reservation",
    entityType: "reservation",
    entityId: reservation.created_id,
    relatedRecords,
    oldValues: {},
    newValues: {
      status: "reserved",
      reservedAt: reservation.created_reserved_at,
      startAt: reservation.created_start_at,
      endAt: reservation.created_end_at,
    },
  });

  revalidatePath("/customer");
  revalidatePath("/customer/reservations");
  revalidatePath("/admin/logs");

  return {
    status: "success",
    message: "Scheduled reservation confirmed. Keep this QR code for entry.",
    reservation: {
      id: reservation.created_id,
      code: reservation.created_code,
      reservedAt: reservation.created_reserved_at,
      locationName: reservation.created_location_name,
      slotCode: reservation.created_slot_code,
      hourlyRatePhp: reservation.created_hourly_rate_php,
    },
  };
}

export async function cancelReservationAction(
  _previousState: ReservationActionState,
  formData: FormData,
): Promise<ReservationActionState> {
  await requireRole("customer");

  const parsed = reservationSchema.safeParse({
    reservationId: formData.get("reservationId"),
  });
  if (!parsed.success) {
    return { status: "error", message: firstIssueMessage(parsed.error) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cancel_reservation", {
    p_reservation_id: parsed.data.reservationId,
  });

  if (error) {
    console.error("Reservation cancellation failed:", error.code, error.message);
    return {
      status: "error",
      message: reservationErrorMessage(error.message),
    };
  }

  if (!data) {
    throw new Error("The cancellation function did not confirm the update.");
  }

  const relatedRecords = await getReservationRelatedRecords(
    supabase,
    parsed.data.reservationId,
  );
  await recordActivity(supabase, {
    action: "reservation.cancelled",
    actionType: "reservation",
    entityType: "reservation",
    entityId: parsed.data.reservationId,
    relatedRecords,
    oldValues: { status: "reserved" },
    newValues: { status: "cancelled" },
  });

  revalidatePath("/customer");
  revalidatePath("/customer/reservations");
  revalidatePath("/admin/logs");
  return { status: "success", message: "Reservation cancelled." };
}
