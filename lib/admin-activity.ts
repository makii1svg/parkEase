import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

export type ActivityActionType =
  | "payment"
  | "check-in"
  | "check-out"
  | "reservation"
  | "account"
  | "settings";

export type ActivityRecord = {
  action: string;
  actionType: ActivityActionType;
  entityType: string;
  entityId: string | null;
  relatedRecords?: Record<string, unknown>;
  oldValues?: Record<string, unknown>;
  newValues?: Record<string, unknown>;
};

export async function recordActivity(
  supabase: SupabaseClient<Database>,
  record: ActivityRecord,
): Promise<void> {
  const { error } = await supabase.rpc("record_structured_activity", {
    p_action: record.action,
    p_action_type: record.actionType,
    p_entity_type: record.entityType,
    p_entity_id: record.entityId,
    p_related_records: record.relatedRecords ?? {},
    p_old_values: record.oldValues ?? {},
    p_new_values: record.newValues ?? {},
  });

  if (error) {
    throw new Error(`Could not record activity: ${error.message}`);
  }
}

export async function recordAdminActivity(
  supabase: SupabaseClient<Database>,
  action: string,
  entityType: string,
  entityId: string | null,
  details: Record<string, unknown>,
): Promise<void> {
  await recordActivity(supabase, {
    action,
    actionType:
      action.startsWith("payment.")
        ? "payment"
        : action.startsWith("reservation.")
          ? "reservation"
          : action.startsWith("attendant.")
            ? "account"
            : "settings",
    entityType,
    entityId,
    relatedRecords: details,
  });
}

export async function getPlateForCode(
  supabase: SupabaseClient<Database>,
  code: string,
): Promise<string | null> {
  if (code.startsWith("PWV-")) {
    const { data, error } = await supabase
      .from("vehicles")
      .select("plate")
      .eq("qr_payload", code)
      .maybeSingle();
    if (error) {
      throw new Error(`Could not load the vehicle plate: ${error.message}`);
    }
    return data?.plate ?? null;
  }

  const { data: reservation, error: reservationError } = await supabase
    .from("reservations")
    .select("vehicle_id")
    .eq("reservation_code", code)
    .maybeSingle();
  if (reservationError) {
    throw new Error(
      `Could not load the reservation vehicle: ${reservationError.message}`,
    );
  }
  if (!reservation?.vehicle_id) {
    return null;
  }

  const { data: vehicle, error: vehicleError } = await supabase
    .from("vehicles")
    .select("plate")
    .eq("id", reservation.vehicle_id)
    .maybeSingle();
  if (vehicleError) {
    throw new Error(`Could not load the vehicle plate: ${vehicleError.message}`);
  }
  return vehicle?.plate ?? null;
}

export async function getReservationRelatedRecords(
  supabase: SupabaseClient<Database>,
  reservationId: string,
): Promise<Record<string, unknown>> {
  const { data: reservation, error: reservationError } = await supabase
    .from("reservations")
    .select("slot_id, vehicle_id")
    .eq("id", reservationId)
    .maybeSingle();
  if (reservationError || !reservation) {
    throw new Error(
      `Could not load the reservation: ${reservationError?.message ?? "Reservation not found."}`,
    );
  }

  const { data: slot, error: slotError } = await supabase
    .from("slots")
    .select("code, location_id")
    .eq("id", reservation.slot_id)
    .maybeSingle();
  if (slotError || !slot) {
    throw new Error(
      `Could not load the reservation slot: ${slotError?.message ?? "Slot not found."}`,
    );
  }

  const { data: location, error: locationError } = await supabase
    .from("locations")
    .select("name")
    .eq("id", slot.location_id)
    .maybeSingle();
  if (locationError || !location) {
    throw new Error(
      `Could not load the reservation location: ${locationError?.message ?? "Location not found."}`,
    );
  }

  let plate: string | null = null;
  if (reservation.vehicle_id) {
    const { data: vehicle, error: vehicleError } = await supabase
      .from("vehicles")
      .select("plate")
      .eq("id", reservation.vehicle_id)
      .maybeSingle();
    if (vehicleError) {
      throw new Error(
        `Could not load the reservation vehicle: ${vehicleError.message}`,
      );
    }
    plate = vehicle?.plate ?? null;
  }

  return {
    slotCode: slot.code,
    locationName: location.name,
    plate,
  };
}
