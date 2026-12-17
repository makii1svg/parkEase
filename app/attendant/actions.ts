"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "../../lib/auth";
import {
  getPlateForCode,
  recordActivity,
} from "../../lib/admin-activity";
import type {
  AttendantLookupMode,
  AttendantLookupOutcome,
  AttendantLookupRecord,
  AttendantReservationVehicleLinkResult,
} from "../../lib/attendant-lookup";
import type { AttendantActionState } from "../../lib/attendant-action-state";
import type { Database } from "../../lib/database.types";
import { createClient } from "../../lib/supabase/server";

type AttendantLookupRow =
  Database["public"]["Functions"]["lookup_attendant_parking"]["Returns"][number];

const entryOpenTimeFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});

const reservationVehicleLinkSchema = z.object({
  reservationCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^PW-[A-F0-9]{24}$/, "Find a valid reservation first."),
  mode: z.enum(["existing", "register"]),
  plate: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, "Enter a valid plate number.")
    .max(20, "Enter a valid plate number.")
    .regex(/^[A-Z0-9 -]+$/, "Enter a valid plate number."),
  vehicleType: z.enum(["car", "motorcycle"]),
});

const lookupSchema = z.object({
  query: z.string().trim().min(1).max(128),
  mode: z.enum(["check-in", "check-out", "payments"]),
});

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

function firstIssueMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Check the reservation details and try again.";
}

function operationErrorMessage(
  message: string,
  operation: "entry" | "exit" | "payment",
): string {
  const normalizedMessage = message.toLowerCase();

  if (operation === "entry") {
    const earlyEntryMatch = /^entry_too_early\|(\d+)$/.exec(normalizedMessage);
    if (earlyEntryMatch) {
      const opensAt = new Date(Number(earlyEntryMatch[1]) * 1000);
      if (!Number.isNaN(opensAt.getTime())) {
        return `Too early to check in. Entry opens at ${entryOpenTimeFormatter.format(opensAt)}.`;
      }
    }

    if (normalizedMessage.includes("entry_cancelled")) {
      return "This reservation was cancelled and cannot be checked in.";
    }
    if (
      normalizedMessage.includes("entry_expired")
      || normalizedMessage.includes("reservation expired")
    ) {
      return "This reservation has expired and cannot be checked in.";
    }
    if (
      normalizedMessage.includes("entry_already_checked_in")
      || normalizedMessage.includes("already been used")
    ) {
      return "This reservation has already been checked in.";
    }
    if (
      normalizedMessage.includes("entry_no_vehicle_linked")
    ) {
      return "No vehicle is linked to this reservation. Choose or register one before confirming entry.";
    }
    if (
      normalizedMessage.includes("entry_vehicle_mismatch")
      || normalizedMessage.includes("does not match the selected slot type")
    ) {
      return "Vehicle mismatch. Choose a slot that fits this vehicle type.";
    }
    if (
      normalizedMessage.includes("entry_unknown_code")
      || normalizedMessage.includes("reservation not found")
      || normalizedMessage.includes("vehicle not found")
      || normalizedMessage.includes("invalid reservation or vehicle code")
    ) {
      return "Unknown code. No matching reservation or registered vehicle was found.";
    }
    if (normalizedMessage.includes("pwd eligibility must be verified")) {
      return "Verify PWD eligibility before confirming entry.";
    }
    if (normalizedMessage.includes("selected location or slot is not available")) {
      return "That slot is no longer available. Choose another available slot.";
    }
    if (normalizedMessage.includes("active reservation")) {
      return "This vehicle already has an active parking session.";
    }
    if (normalizedMessage.includes("rate has not been configured")) {
      return "A parking rate is not configured for this vehicle type at this location.";
    }
    if (normalizedMessage.includes("reservation has not reached its allowed entry time")) {
      return "This reservation is too early for entry. Check its scheduled reservation time.";
    }
    return "Entry could not be confirmed. Refresh the reservation details and try again.";
  }

  if (
    normalizedMessage.includes("reservation not found") ||
    normalizedMessage.includes("invalid reservation code")
  ) {
    return "Reservation code not found. Check the code and try again.";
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

function toAttendantLookupRecord(
  result: AttendantLookupRow,
): AttendantLookupRecord {
  return {
    code: result.code_to_use,
    vehicleCode: result.vehicle_code,
    reservationCode: result.reservation_code,
    reservationStatus: result.reservation_status,
    plate: result.plate,
    vehicleType: result.vehicle_type,
    customerName: result.customer_name,
    slotCode: result.slot_code,
    slotType: result.slot_type,
    locationName: result.location_name,
    reservedAt: result.reserved_at,
    startAt: result.start_at,
    endAt: result.end_at,
    entryAt: result.entry_at,
    exitAt: result.exit_at,
    hourlyRatePhp: result.hourly_rate_php,
    feePhp: result.fee_php,
    feeDuePhp: result.fee_due_php,
    secondsParked: result.seconds_parked,
    entryBlockedReason: null,
    availableVehicles: [],
  };
}

function entryBlockReasonMessage(reason: string | null): string | null {
  if (!reason) {
    return null;
  }

  const earlyEntryMatch = /^ENTRY_TOO_EARLY\|(\d+)$/.exec(reason);
  if (earlyEntryMatch) {
    const opensAt = new Date(Number(earlyEntryMatch[1]) * 1000);
    if (!Number.isNaN(opensAt.getTime())) {
      return `Too early to check in. Entry opens at ${entryOpenTimeFormatter.format(opensAt)}.`;
    }
  }

  const messages: Record<string, string> = {
    ENTRY_EXPIRED: "This reservation has expired and cannot be checked in.",
    ENTRY_CANCELLED: "This reservation was cancelled and cannot be checked in.",
    ENTRY_ALREADY_CHECKED_IN: "This reservation has already been checked in.",
    ENTRY_NO_VEHICLE_LINKED: "No vehicle is linked to this reservation.",
    ENTRY_UNKNOWN_CODE: "Unknown code. No matching reservation was found.",
  };

  return messages[reason] ?? "Entry status could not be verified. Refresh and try again.";
}

function invalidateParkingViews(): void {
  revalidatePath("/attendant");
  revalidatePath("/attendant/check-in");
  revalidatePath("/attendant/check-out");
  revalidatePath("/attendant/payments");
  revalidatePath("/admin/logs");
  revalidatePath("/customer");
  revalidatePath("/customer/reservations");
}

export async function lookupAttendantParkingAction(input: {
  query: string;
  mode: AttendantLookupMode;
}): Promise<AttendantLookupOutcome> {
  await requireRole("attendant");

  const parsed = lookupSchema.safeParse(input);
  if (!parsed.success) {
    return { kind: "error", message: "Enter a QR code or plate number." };
  }

  const supabase = await createClient();
  const isQrCode = /^PW-(?:[A-F0-9]{24})$|^PWV-(?:[A-F0-9]{32})$/i.test(
    parsed.data.query,
  );
  if (parsed.data.mode === "check-in" && !isQrCode) {
    const { data: todayMatches, error: searchError } = await supabase.rpc(
      "search_attendant_today_by_plate",
      { p_plate: parsed.data.query },
    );

    if (searchError) {
      console.error("Attendant plate search failed:", searchError.code, searchError.message);
      return {
        kind: "error",
        message: "Could not search today’s reservations. Please try again.",
      };
    }

    if (todayMatches.length > 0) {
      const lookupResults = await Promise.all(
        todayMatches.map((match) =>
          supabase.rpc("lookup_attendant_parking", {
            p_lookup: match.reservation_code,
          }),
        ),
      );
      const records: AttendantLookupRecord[] = [];
      for (const result of lookupResults) {
        if (result.error) {
          console.error(
            "Attendant plate search result lookup failed:",
            result.error.code,
            result.error.message,
          );
          return {
            kind: "error",
            message: "Could not load today’s matching parking records. Please try again.",
          };
        }

        const row = result.data?.[0];
        if (!row) {
          console.error("Attendant plate search returned a record without details.");
          return {
            kind: "error",
            message: "Could not load today’s matching parking records. Please try again.",
          };
        }
        records.push(toAttendantLookupRecord(row));
      }
      return { kind: "matches", records };
    }
  }

  const { data, error } = await supabase.rpc("lookup_attendant_parking", {
    p_lookup: parsed.data.query,
  });

  if (error) {
    const message = error.message.toLowerCase();
    if (
      message.includes("vehicle not found")
      || message.includes("parking record not found")
    ) {
      return {
        kind: "not-found",
        message: "Unknown code or plate. No matching reservation or registered vehicle was found.",
      };
    }

    console.error("Attendant parking lookup failed:", error.code, error.message);
    return {
      kind: "error",
      message: "Could not look up that vehicle. Please try again.",
    };
  }

  const result = data[0];
  if (!result) {
    throw new Error("The parking lookup returned no result.");
  }

  const record = toAttendantLookupRecord(result);

  if (parsed.data.mode === "check-in" && record.reservationCode) {
    const { data: blockReason, error: readinessError } = await supabase.rpc(
      "get_attendant_entry_block_reason",
      { p_reservation_code: record.reservationCode },
    );

    if (readinessError) {
      console.error(
        "Attendant entry readiness lookup failed:",
        readinessError.code,
        readinessError.message,
      );
      return {
        kind: "error",
        message: "Could not verify whether entry is allowed. Please try again.",
      };
    }

    record.entryBlockedReason = entryBlockReasonMessage(blockReason);
    if (record.reservationStatus === "reserved") {
      if (blockReason === "ENTRY_EXPIRED") {
        record.reservationStatus = "expired";
      } else if (blockReason === "ENTRY_CANCELLED") {
        record.reservationStatus = "cancelled";
      } else if (blockReason === "ENTRY_ALREADY_CHECKED_IN") {
        record.reservationStatus = "occupied";
      }
    }

    if (
      record.reservationStatus === "reserved" &&
      (!record.plate || !record.vehicleType)
    ) {
      const { data: vehicles, error: vehiclesError } = await supabase.rpc(
        "get_attendant_reservation_vehicles",
        { p_reservation_code: record.reservationCode },
      );
      if (vehiclesError) {
        console.error(
          "Attendant reservation vehicles lookup failed:",
          vehiclesError.code,
          vehiclesError.message,
        );
        return {
          kind: "error",
          message: "Could not load vehicles for this reservation. Please try again.",
        };
      }

      record.availableVehicles = vehicles.map((vehicle) => ({
        plate: vehicle.plate,
        vehicleType:
          vehicle.vehicle_type === "motorcycle" ? "motorcycle" : "car",
      }));
      if (!record.entryBlockedReason) {
        record.entryBlockedReason = "No vehicle is linked to this reservation.";
      }
    }
  }

  const status = record.reservationStatus;
  if (parsed.data.mode === "check-in") {
    if (status === "occupied") {
      return {
        kind: "wrong-step",
        message: "This vehicle has already checked in.",
        href: "/attendant/check-out",
      };
    }
    if (status === "awaiting_payment") {
      return {
        kind: "wrong-step",
        message: "This vehicle has checked out and is waiting for payment.",
        href: "/attendant/payments",
      };
    }
    if (
      status === "reserved"
      || status === "completed"
      || status === "cancelled"
      || status === "expired"
      || status === null
    ) {
      return { kind: "found", record };
    }
    throw new Error("The parking lookup returned an unsupported reservation state.");
  }

  if (parsed.data.mode === "check-out") {
    if (status === "reserved") {
      return {
        kind: "wrong-step",
        message: "This vehicle has not checked in yet.",
        href: "/attendant/check-in",
      };
    }
    if (status === "awaiting_payment") {
      return {
        kind: "wrong-step",
        message: "This vehicle has checked out. Record its payment next.",
        href: "/attendant/payments",
      };
    }
    if (status === "occupied") {
      return { kind: "found", record };
    }
    return {
      kind: "not-found",
      message: "No active parking session was found for this vehicle.",
    };
  }

  if (status === "reserved") {
    return {
      kind: "wrong-step",
      message: "This vehicle has not checked in yet.",
      href: "/attendant/check-in",
    };
  }
  if (status === "occupied") {
    return {
      kind: "wrong-step",
      message: "This vehicle has not checked out yet.",
      href: "/attendant/check-out",
    };
  }
  if (status === "awaiting_payment") {
    return { kind: "found", record };
  }

  return {
    kind: "not-found",
    message: "No payment is due for this vehicle.",
  };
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
      message: "This reservation has expired and cannot be checked in.",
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

export async function linkAttendantReservationVehicleAction(input: {
  reservationCode: string;
  mode: "existing" | "register";
  plate: string;
  vehicleType: "car" | "motorcycle";
}): Promise<AttendantReservationVehicleLinkResult> {
  const profile = await requireRole("attendant");
  const parsed = reservationVehicleLinkSchema.safeParse(input);
  if (!parsed.success) {
    return {
      status: "error",
      message: firstIssueMessage(parsed.error),
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc(
    "link_attendant_reservation_vehicle",
    {
      p_reservation_code: parsed.data.reservationCode,
      p_plate: parsed.data.plate,
      p_vehicle_type: parsed.data.vehicleType,
      p_is_new_vehicle: parsed.data.mode === "register",
    },
  );

  if (error) {
    console.error(
      "Attendant reservation vehicle link failed:",
      error.code,
      error.message,
    );
    const message = error.message.toLowerCase();
    if (
      message.includes("unique") ||
      message.includes("duplicate key") ||
      message.includes("already registered")
    ) {
      return {
        status: "error",
        message: "That plate is already registered. Choose the customer's existing vehicle.",
      };
    }
    if (message.includes("does not match the selected slot type")) {
      return {
        status: "error",
        message: "That vehicle type does not fit the reserved slot.",
      };
    }
    if (message.includes("rate has not been configured")) {
      return {
        status: "error",
        message: "A rate is not configured for this vehicle type at the location.",
      };
    }
    if (message.includes("already linked")) {
      return {
        status: "error",
        message: "A vehicle is already linked. Find the reservation again to refresh it.",
      };
    }
    if (message.includes("only reserved")) {
      return {
        status: "error",
        message: "Only a reserved booking can have a vehicle linked.",
      };
    }
    return {
      status: "error",
      message: "The vehicle could not be linked. Refresh the reservation and try again.",
    };
  }

  const linkedVehicle = data[0];
  if (!linkedVehicle) {
    throw new Error("The vehicle link function returned no vehicle.");
  }

  await recordActivity(supabase, {
    action: "reservation.vehicle_linked",
    actionType: "reservation",
    entityType: "reservation",
    entityId: linkedVehicle.created_reservation_id,
    relatedRecords: {
      plate: linkedVehicle.created_plate,
      customerName: profile.full_name,
      reservationCode: parsed.data.reservationCode,
    },
    oldValues: { vehicleLinked: false },
    newValues: {
      vehicleLinked: true,
      plate: linkedVehicle.created_plate,
      vehicleType: linkedVehicle.created_vehicle_type,
    },
  });

  invalidateParkingViews();
  return {
    status: "success",
    message: "Vehicle linked to the reservation.",
    vehicle: {
      plate: linkedVehicle.created_plate,
      vehicleType:
        linkedVehicle.created_vehicle_type === "motorcycle"
          ? "motorcycle"
          : "car",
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
