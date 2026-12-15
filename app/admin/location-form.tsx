"use client";

import Image from "next/image";
import { useActionState } from "react";
import type { Database } from "../../lib/database.types";
import {
  initialLocationActionState,
} from "../../lib/location-action-state";
import { saveLocationAction } from "./actions";

type Location = Database["public"]["Tables"]["locations"]["Row"];

type LocationFormProps = {
  location: Location | null;
  photoUrl: string | null;
};

const fieldClassName =
  "mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-950 outline-none transition focus:border-cyan-700 focus:ring-2 focus:ring-cyan-700/20";
const labelClassName = "block text-sm font-medium text-slate-800";

export function LocationForm({ location, photoUrl }: LocationFormProps) {
  const [state, formAction, isPending] = useActionState(
    saveLocationAction,
    initialLocationActionState,
  );
  const formId = location?.id ?? "new-location";

  return (
    <form
      action={formAction}
      className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5"
    >
      {location && <input name="id" type="hidden" value={location.id} />}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelClassName} htmlFor={`${formId}-code`}>
            Location code
          </label>
          <input
            autoCapitalize="characters"
            className={fieldClassName}
            defaultValue={location?.code ?? ""}
            id={`${formId}-code`}
            maxLength={30}
            name="code"
            pattern="[A-Za-z0-9-]+"
            placeholder="DAVAO-PUBLIC"
            required
          />
        </div>
        <div>
          <label className={labelClassName} htmlFor={`${formId}-name`}>
            Location name
          </label>
          <input
            className={fieldClassName}
            defaultValue={location?.name ?? ""}
            id={`${formId}-name`}
            maxLength={100}
            name="name"
            required
          />
        </div>
      </div>

      <div>
        <label className={labelClassName} htmlFor={`${formId}-address`}>
          Davao City address
        </label>
        <input
          autoComplete="street-address"
          className={fieldClassName}
          defaultValue={location?.address ?? ""}
          id={`${formId}-address`}
          maxLength={250}
          name="address"
          placeholder="Address, Davao City"
          required
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelClassName} htmlFor={`${formId}-type`}>
            Parking type
          </label>
          <input
            className={fieldClassName}
            defaultValue={location?.parking_type ?? ""}
            id={`${formId}-type`}
            maxLength={60}
            name="parkingType"
            placeholder="Public lot, surface lot, building..."
            required
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={labelClassName} htmlFor={`${formId}-start-hours`}>
              Opens
            </label>
            <input
              className={fieldClassName}
              defaultValue={location?.operating_start_time ?? ""}
              id={`${formId}-start-hours`}
              name="operatingStartTime"
              type="time"
            />
          </div>
          <div>
            <label className={labelClassName} htmlFor={`${formId}-end-hours`}>
              Closes
            </label>
            <input
              className={fieldClassName}
              defaultValue={location?.operating_end_time ?? ""}
              id={`${formId}-end-hours`}
              name="operatingEndTime"
              type="time"
            />
          </div>
        </div>
      </div>
      <input
        name="operatingHours"
        type="hidden"
        value={location?.operating_hours ?? "To be configured"}
      />

      <div>
        <label className={labelClassName} htmlFor={`${formId}-status`}>
          Location status
        </label>
        <select
          className={fieldClassName}
          defaultValue={location?.status ?? "closed"}
          id={`${formId}-status`}
          name="status"
        >
          <option value="open">Open</option>
          <option value="closed">Closed</option>
          <option value="maintenance">Maintenance</option>
        </select>
      </div>

      <div>
        <label className={labelClassName} htmlFor={`${formId}-photo`}>
          Parking lot photo
        </label>
        <input
          accept="image/jpeg,image/png,image/webp"
          className="mt-1.5 block w-full text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-slate-200 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-slate-800 hover:file:bg-slate-300"
          id={`${formId}-photo`}
          name="photo"
          type="file"
        />
        <p className="mt-1.5 text-xs text-slate-500">
          JPEG, PNG, or WebP; maximum size 5 MB.
        </p>
        {photoUrl && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Image
              alt={`${location?.name ?? "Parking location"} photo`}
              className="h-20 w-32 rounded-lg border border-slate-200 object-cover"
              height={80}
              src={photoUrl}
              unoptimized
              width={128}
            />
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input name="removePhoto" type="checkbox" />
              Remove current photo
            </label>
          </div>
        )}
      </div>

      {state.status !== "idle" && (
        <p
          aria-live="polite"
          className={
            state.status === "error"
              ? "rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800"
              : "rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
          }
          role={state.status === "error" ? "alert" : "status"}
        >
          {state.message}
        </p>
      )}

      <button
        className="rounded-lg bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 disabled:cursor-wait disabled:opacity-70"
        disabled={isPending}
        type="submit"
      >
        {isPending
          ? "Saving..."
          : location
            ? "Save location"
            : "Add location"}
      </button>
    </form>
  );
}
