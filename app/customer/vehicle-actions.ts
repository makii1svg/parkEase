"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "../../lib/auth";
import type { VehicleActionState } from "../../lib/vehicle-action-state";
import { createClient } from "../../lib/supabase/server";

const vehicleSchema = z.object({
  id: z.uuid().optional(),
  plate: z
    .string()
    .trim()
    .min(2, "Enter a plate number.")
    .max(20)
    .regex(/^[A-Za-z0-9 -]+$/, "Use letters, numbers, spaces, and hyphens.")
    .transform((value) => value.toUpperCase()),
  make: z.string().trim().max(60).transform((value) => value || null),
  model: z.string().trim().max(60).transform((value) => value || null),
  vehicleType: z.enum(["car", "motorcycle"]),
});

const vehicleIdSchema = z.uuid("Invalid vehicle.");

function firstIssueMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Check the vehicle details and try again.";
}

function actionError(
  previousState: VehicleActionState,
  error: { code?: string; message: string },
  operation: string,
): VehicleActionState {
  console.error(`Vehicle ${operation} failed:`, error.code, error.message);

  if (error.code === "23505" && (operation === "add" || operation === "update")) {
    return {
      status: "error",
      message: "That plate number is already registered.",
    };
  }
  if (error.code === "23505") {
    return {
      status: "error",
      message: `Could not ${operation} the vehicle because its new QR must be unique. Please try again.`,
    };
  }

  return {
    ...previousState,
    status: "error",
    message: `Could not ${operation} the vehicle: ${error.message}`,
  };
}

export async function saveCustomerVehicleAction(
  previousState: VehicleActionState,
  formData: FormData,
): Promise<VehicleActionState> {
  await requireRole("customer");

  const parsed = vehicleSchema.safeParse({
    id: formData.get("id") || undefined,
    plate: formData.get("plate"),
    make: formData.get("make") ?? "",
    model: formData.get("model") ?? "",
    vehicleType: formData.get("vehicleType"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: firstIssueMessage(parsed.error),
    };
  }

  const supabase = await createClient();
  const { error } = parsed.data.id
    ? await supabase.rpc("update_customer_vehicle", {
        p_vehicle_id: parsed.data.id,
        p_plate: parsed.data.plate,
        p_make: parsed.data.make,
        p_model: parsed.data.model,
        p_vehicle_type: parsed.data.vehicleType,
      })
    : await supabase.rpc("create_customer_vehicle", {
        p_plate: parsed.data.plate,
        p_make: parsed.data.make,
        p_model: parsed.data.model,
        p_vehicle_type: parsed.data.vehicleType,
      });

  if (error) {
    return actionError(previousState, error, parsed.data.id ? "update" : "add");
  }

  revalidatePath("/customer/vehicles");
  revalidatePath("/customer");
  return {
    status: "success",
    message: parsed.data.id ? "Vehicle updated." : "Vehicle added.",
  };
}

export async function deleteCustomerVehicleAction(
  previousState: VehicleActionState,
  formData: FormData,
): Promise<VehicleActionState> {
  await requireRole("customer");
  const parsed = vehicleIdSchema.safeParse(formData.get("vehicleId"));

  if (!parsed.success) {
    return { status: "error", message: firstIssueMessage(parsed.error) };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_customer_vehicle", {
    p_vehicle_id: parsed.data,
  });

  if (error) {
    return actionError(previousState, error, "remove");
  }

  revalidatePath("/customer/vehicles");
  revalidatePath("/customer");
  return {
    status: "success",
    message: "Vehicle removed. Its records are retained.",
  };
}

export async function regenerateVehicleQrAction(
  previousState: VehicleActionState,
  formData: FormData,
): Promise<VehicleActionState> {
  await requireRole("customer");
  const parsed = vehicleIdSchema.safeParse(formData.get("vehicleId"));

  if (!parsed.success) {
    return { status: "error", message: firstIssueMessage(parsed.error) };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("regenerate_customer_vehicle_qr", {
    p_vehicle_id: parsed.data,
  });

  if (error) {
    return actionError(previousState, error, "regenerate QR for");
  }

  revalidatePath("/customer/vehicles");
  return { status: "success", message: "Vehicle QR regenerated." };
}
