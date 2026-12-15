"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordActivity } from "../../lib/admin-activity";
import { requireRole } from "../../lib/auth";
import type { LocationActionState } from "../../lib/location-action-state";
import { createClient } from "../../lib/supabase/server";

const locationSchema = z.object({
  id: z.uuid().optional(),
  code: z
    .string()
    .trim()
    .min(2, "Enter a location code.")
    .max(30)
    .regex(/^[A-Za-z0-9-]+$/, "Use letters, numbers, and hyphens for the code.")
    .transform((value) => value.toUpperCase()),
  name: z.string().trim().min(2, "Enter a location name.").max(100),
  address: z
    .string()
    .trim()
    .min(5, "Enter the location address.")
    .max(250)
    .refine((value) => /\bDavao City\b/i.test(value), {
      message: "The address must be in Davao City.",
    }),
  parkingType: z.string().trim().min(2, "Enter the parking type.").max(60),
  operatingHours: z.string().trim().min(3, "Enter operating hours.").max(120),
  operatingStartTime: z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a valid opening time.").or(z.literal("")),
  operatingEndTime: z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a valid closing time.").or(z.literal("")),
  status: z.enum(["open", "closed", "maintenance"]),
}).superRefine((value, context) => {
  if ((value.operatingStartTime === "") !== (value.operatingEndTime === "")) {
    context.addIssue({
      code: "custom",
      message: "Set both opening and closing times.",
      path: ["operatingStartTime"],
    });
  }

  if (
    value.operatingStartTime
    && value.operatingEndTime
    && value.operatingStartTime >= value.operatingEndTime
  ) {
    context.addIssue({
      code: "custom",
      message: "Closing time must be later than opening time.",
      path: ["operatingEndTime"],
    });
  }
});

const slotStatusSchema = z.object({
  slotId: z.uuid("Invalid slot."),
  status: z.enum(["available", "maintenance"]),
});

const imageExtensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const maxPhotoSize = 5 * 1024 * 1024;
const activeReservationStatuses = [
  "reserved",
  "occupied",
  "awaiting_payment",
] as const;

function firstIssueMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Check the information and try again.";
}

async function removeUploadedPhoto(
  supabase: Awaited<ReturnType<typeof createClient>>,
  path: string,
): Promise<string | null> {
  const { error } = await supabase.storage.from("parking-lots").remove([path]);
  return error ? ` The uploaded photo could not be removed: ${error.message}` : null;
}

export async function saveLocationAction(
  _previousState: LocationActionState,
  formData: FormData,
): Promise<LocationActionState> {
  await requireRole("admin");

  const parsed = locationSchema.safeParse({
    id: formData.get("id") || undefined,
    code: formData.get("code"),
    name: formData.get("name"),
    address: formData.get("address"),
    parkingType: formData.get("parkingType"),
    operatingHours: formData.get("operatingHours"),
    operatingStartTime: formData.get("operatingStartTime") || "",
    operatingEndTime: formData.get("operatingEndTime") || "",
    status: formData.get("status"),
  });

  if (!parsed.success) {
    return { status: "error", message: firstIssueMessage(parsed.error) };
  }

  const photoEntry = formData.get("photo");
  if (photoEntry !== null && !(photoEntry instanceof File)) {
    return { status: "error", message: "Choose an image file." };
  }

  const photo = photoEntry instanceof File && photoEntry.size > 0
    ? photoEntry
    : null;

  if (photo && photo.size > maxPhotoSize) {
    return { status: "error", message: "Photos must be 5 MB or smaller." };
  }

  const photoExtension = photo ? imageExtensions[photo.type] : undefined;
  if (photo && !photoExtension) {
    return {
      status: "error",
      message: "Use a JPEG, PNG, or WebP photo.",
    };
  }

  const supabase = await createClient();
  let previousPhotoPath: string | null = null;
  let previousLocation: {
    code: string;
    name: string;
    status: "open" | "closed" | "maintenance";
  } | null = null;

  if (parsed.data.id) {
    const { data: existingLocation, error: lookupError } = await supabase
      .from("locations")
      .select("id, photo_path, code, name, status")
      .eq("id", parsed.data.id)
      .maybeSingle();

    if (lookupError) {
      return {
        status: "error",
        message: `Could not load the location: ${lookupError.message}`,
      };
    }

    if (!existingLocation) {
      return { status: "error", message: "That location no longer exists." };
    }

    previousPhotoPath = existingLocation.photo_path;
    previousLocation = {
      code: existingLocation.code,
      name: existingLocation.name,
      status: existingLocation.status,
    };
  }

  let uploadedPhotoPath: string | null = null;
  if (photo && photoExtension) {
    uploadedPhotoPath = `location-photos/${randomUUID()}.${photoExtension}`;
    const { error: uploadError } = await supabase.storage
      .from("parking-lots")
      .upload(uploadedPhotoPath, photo, {
        contentType: photo.type,
        upsert: false,
      });

    if (uploadError) {
      return {
        status: "error",
        message: `Could not upload the photo: ${uploadError.message}`,
      };
    }
  }

  const photoPath =
    uploadedPhotoPath ??
    (formData.get("removePhoto") === "on" ? null : previousPhotoPath);
  const locationValues = {
    code: parsed.data.code,
    name: parsed.data.name,
    address: parsed.data.address,
    parking_type: parsed.data.parkingType,
    operating_hours:
      parsed.data.operatingStartTime && parsed.data.operatingEndTime
        ? `${parsed.data.operatingStartTime}-${parsed.data.operatingEndTime}`
        : parsed.data.operatingHours,
    operating_start_time: parsed.data.operatingStartTime || null,
    operating_end_time: parsed.data.operatingEndTime || null,
    status: parsed.data.status,
    photo_path: photoPath,
  };

  const saveResult = parsed.data.id
    ? await supabase
        .from("locations")
        .update(locationValues)
        .eq("id", parsed.data.id)
        .select("id")
        .maybeSingle()
    : await supabase
        .from("locations")
        .insert(locationValues)
        .select("id")
        .maybeSingle();

  if (saveResult.error || !saveResult.data) {
    const databaseMessage = saveResult.error?.message ?? "Location was not saved.";
    const cleanupMessage = uploadedPhotoPath
      ? await removeUploadedPhoto(supabase, uploadedPhotoPath)
      : null;

    return {
      status: "error",
      message: `Could not save the location: ${databaseMessage}${cleanupMessage ?? ""}`,
    };
  }

  try {
    await recordActivity(supabase, {
      action: parsed.data.id ? "location.updated" : "location.created",
      actionType: "settings",
      entityType: "location",
      entityId: saveResult.data.id,
      relatedRecords: {
        locationName: parsed.data.name,
        locationCode: parsed.data.code,
      },
      oldValues: previousLocation
        ? {
            locationName: previousLocation.name,
            locationCode: previousLocation.code,
            status: previousLocation.status,
          }
        : {},
      newValues: {
        locationName: parsed.data.name,
        locationCode: parsed.data.code,
        status: parsed.data.status,
      },
    });
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error
          ? `Location saved, but activity logging failed: ${error.message}`
          : "Location saved, but activity logging failed.",
    };
  }

  let message = parsed.data.id ? "Location updated." : "Location added with 20 slots.";
  if (
    previousPhotoPath &&
    previousPhotoPath !== photoPath &&
    previousPhotoPath.startsWith("location-photos/")
  ) {
    const { error: removeError } = await supabase.storage
      .from("parking-lots")
      .remove([previousPhotoPath]);

    if (removeError) {
      message = `Location saved, but the previous photo could not be removed: ${removeError.message}`;
    }
  }

  revalidatePath("/admin");
  revalidatePath("/admin/logs");
  revalidatePath("/admin/locations");
  revalidatePath("/admin/slots");
  revalidatePath("/customer");
  return { status: "success", message };
}

export async function updateSlotStatusAction(
  _previousState: LocationActionState,
  formData: FormData,
): Promise<LocationActionState> {
  await requireRole("admin");

  const parsed = slotStatusSchema.safeParse({
    slotId: formData.get("slotId"),
    status: formData.get("status"),
  });

  if (!parsed.success) {
    return { status: "error", message: firstIssueMessage(parsed.error) };
  }

  const supabase = await createClient();
  const { data: slotContext, error: slotContextError } = await supabase
    .from("slots")
    .select("id, code, location_id, status")
    .eq("id", parsed.data.slotId)
    .maybeSingle();

  if (slotContextError || !slotContext) {
    return {
      status: "error",
      message: `Could not load the slot: ${slotContextError?.message ?? "Slot not found."}`,
    };
  }

  const { data: locationContext, error: locationContextError } =
    await supabase
      .from("locations")
      .select("name")
      .eq("id", slotContext.location_id)
      .maybeSingle();

  if (locationContextError || !locationContext) {
    return {
      status: "error",
      message: `Could not load the location: ${locationContextError?.message ?? "Location not found."}`,
    };
  }

  if (parsed.data.status === "maintenance") {
    const { data: activeReservation, error: reservationError } = await supabase
      .from("reservations")
      .select("id")
      .eq("slot_id", parsed.data.slotId)
      .in("status", activeReservationStatuses)
      .limit(1)
      .maybeSingle();

    if (reservationError) {
      return {
        status: "error",
        message: `Could not verify slot use: ${reservationError.message}`,
      };
    }

    if (activeReservation) {
      return {
        status: "error",
        message: "A reserved or occupied slot cannot be marked for maintenance.",
      };
    }
  }

  const { data: updatedSlot, error } = await supabase
    .from("slots")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.slotId)
    .select("id")
    .maybeSingle();

  if (error || !updatedSlot) {
    return {
      status: "error",
      message: `Could not update the slot: ${error?.message ?? "Slot not found."}`,
    };
  }

  try {
    await recordActivity(supabase, {
      action: "slot.status_updated",
      actionType: "settings",
      entityType: "slot",
      entityId: parsed.data.slotId,
      relatedRecords: {
        slotCode: slotContext.code,
        locationName: locationContext.name,
      },
      oldValues: { status: slotContext.status },
      newValues: { status: parsed.data.status },
    });
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error
          ? `Slot updated, but activity logging failed: ${error.message}`
          : "Slot updated, but activity logging failed.",
    };
  }

  revalidatePath("/admin");
  revalidatePath("/admin/logs");
  revalidatePath("/admin/slots");
  revalidatePath("/customer");
  return { status: "success", message: "Slot status updated." };
}
