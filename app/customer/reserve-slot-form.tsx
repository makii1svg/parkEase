"use client";

import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useActionState, useState } from "react";
import {
  initialReservationActionState,
} from "../../lib/reservation-action-state";
import {
  createReservationAction,
  createScheduledReservationAction,
} from "./reservation-actions";

type VehicleSummary = {
  id: string;
  plate: string;
  vehicle_type: "car" | "motorcycle";
};

type ReserveSlotFormProps = {
  slotCode: string;
  slotId: string;
  status: "available" | "reserved" | "occupied" | "maintenance";
  slotType: "regular" | "motorcycle" | "pwd";
  vehicles: VehicleSummary[];
  operatingStart: string | null;
  operatingEnd: string | null;
};

export function ReserveSlotForm({
  slotCode,
  slotId,
  status,
  slotType,
  vehicles,
  operatingStart,
  operatingEnd,
}: ReserveSlotFormProps) {
  const [state, formAction, isPending] = useActionState(
    createReservationAction,
    initialReservationActionState,
  );
  const [scheduledState, scheduledFormAction, isScheduledPending] = useActionState(
    createScheduledReservationAction,
    initialReservationActionState,
  );
  const [vehicleId, setVehicleId] = useState("");
  const showReservation = state.reservation !== undefined;
  const showScheduledReservation = scheduledState.reservation !== undefined;
  const scheduledEnabled =
    operatingStart !== null && operatingEnd !== null;
  const eligibleVehicles = vehicles.filter((vehicle) =>
    slotType === "motorcycle"
      ? vehicle.vehicle_type === "motorcycle"
      : slotType === "regular" || slotType === "pwd"
        ? vehicle.vehicle_type === "car"
        : false,
  );
  const selectedVehicleId = vehicleId || eligibleVehicles[0]?.id || "";

  return (
    <div className="mt-2 space-y-2">
      {status === "available" && !showReservation ? (
        <form action={formAction} className="space-y-2">
          <input name="slotId" type="hidden" value={slotId} />
          {eligibleVehicles.length > 0 ? (
            <label
              className="block text-xs font-semibold text-slate-700"
              htmlFor={`reserve-vehicle-${slotId}`}
            >
              Reserve with
              <select
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-950"
                id={`reserve-vehicle-${slotId}`}
                name="vehicleId"
                onChange={(event) => setVehicleId(event.target.value)}
                required
                value={selectedVehicleId}
              >
                {eligibleVehicles.map((vehicle) => (
                  <option key={vehicle.id} value={vehicle.id}>
                    {vehicle.plate} · {vehicle.vehicle_type === "car" ? "Car" : "Motorcycle"}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="text-xs text-slate-600">
              No matching vehicle registered.{" "}
              <Link
                className="font-semibold text-indigo-700 underline-offset-2 hover:underline"
                href="/customer/vehicles"
              >
                Add a vehicle
              </Link>{" "}
              before reserving.
            </p>
          )}
          <button
            className="rounded-md bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-wait disabled:opacity-70"
            disabled={isPending || eligibleVehicles.length === 0}
            type="submit"
          >
            {isPending ? "Reserving..." : "Reserve"}
          </button>
        </form>
      ) : (
        <span className="text-xs font-medium">
          {status === "available" && showReservation
            ? "Reserved by you"
            : null}
        </span>
      )}

      {status === "available"
        && !showScheduledReservation
        && eligibleVehicles.length > 0
        && scheduledEnabled && (
        <form action={scheduledFormAction} className="space-y-2 border-t border-slate-200 pt-2">
          <input name="slotId" type="hidden" value={slotId} />
          <label className="block text-xs font-semibold text-slate-700" htmlFor={`vehicle-${slotId}`}>
            Vehicle
          </label>
          <select
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-950"
            id={`vehicle-${slotId}`}
            name="vehicleId"
            onChange={(event) => setVehicleId(event.target.value)}
            value={selectedVehicleId}
          >
            {eligibleVehicles.map((vehicle) => (
              <option key={vehicle.id} value={vehicle.id}>
                {vehicle.plate} · {vehicle.vehicle_type === "car" ? "Car" : "Motorcycle"}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-1 gap-2">
            <label className="block text-xs font-semibold text-slate-700" htmlFor={`start-${slotId}`}>
              Start
              <input
                className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs"
                id={`start-${slotId}`}
                name="startAt"
                required
                type="datetime-local"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700" htmlFor={`end-${slotId}`}>
              End
              <input
                className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs"
                id={`end-${slotId}`}
                name="endAt"
                required
                type="datetime-local"
              />
            </label>
          </div>
          <button
            className="w-full rounded-md bg-indigo-600 px-2.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-70"
            disabled={isScheduledPending}
            type="submit"
          >
            {isScheduledPending ? "Scheduling..." : "Schedule"}
          </button>
        </form>
      )}

      {state.status !== "idle" && !showReservation && (
        <p
          aria-live="polite"
          className={
            state.status === "error"
              ? "mt-2 text-xs text-red-800"
              : "mt-2 text-xs text-emerald-800"
          }
          role={state.status === "error" ? "alert" : "status"}
        >
          {state.message}
        </p>
      )}

      {scheduledState.status !== "idle" && !showScheduledReservation && (
        <p
          aria-live="polite"
          className={
            scheduledState.status === "error"
              ? "text-xs text-red-800"
              : "text-xs text-emerald-800"
          }
          role={scheduledState.status === "error" ? "alert" : "status"}
        >
          {scheduledState.message}
        </p>
      )}

      {state.reservation && (
        <div className="mt-3 rounded-lg border border-cyan-200 bg-white p-3">
          <p aria-live="polite" className="text-xs font-semibold text-emerald-800">
            {state.message}
          </p>
          <div
            aria-label={`Entry QR code for reservation ${state.reservation.code}`}
            className="mt-2 inline-flex rounded-md border border-slate-200 bg-white p-2"
            role="img"
          >
            <QRCodeSVG
              level="M"
              marginSize={4}
              size={144}
              title={`Entry QR code for ${slotCode}`}
              value={state.reservation.code}
            />
          </div>
          <p className="mt-1 break-all font-mono text-xs font-semibold text-slate-900">
            {state.reservation.code}
          </p>
          <Link
            className="mt-2 inline-flex text-xs font-semibold text-cyan-800 underline-offset-4 hover:underline"
            href="/customer/reservations"
          >
            View reservation history
          </Link>
        </div>
      )}

      {scheduledState.reservation && (
        <div className="mt-2 rounded-lg border border-indigo-200 bg-white p-3">
          <p aria-live="polite" className="text-xs font-semibold text-emerald-800">
            {scheduledState.message}
          </p>
          <div
            aria-label={`Entry QR code for reservation ${scheduledState.reservation.code}`}
            className="mt-2 inline-flex rounded-md border border-slate-200 bg-white p-2"
            role="img"
          >
            <QRCodeSVG
              level="M"
              marginSize={4}
              size={144}
              title={`Entry QR code for ${slotCode}`}
              value={scheduledState.reservation.code}
            />
          </div>
          <p className="mt-1 break-all font-mono text-xs font-semibold text-slate-900">
            {scheduledState.reservation.code}
          </p>
        </div>
      )}
    </div>
  );
}
