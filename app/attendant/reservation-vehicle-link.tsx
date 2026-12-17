"use client";

import { useState, useTransition, type FormEvent } from "react";
import { linkAttendantReservationVehicleAction } from "./actions";
import type { AttendantLookupRecord } from "../../lib/attendant-lookup";

type VehicleDetails = {
  plate: string;
  vehicleType: "car" | "motorcycle";
};

function slotVehicleType(
  slotType: AttendantLookupRecord["slotType"],
): "car" | "motorcycle" | null {
  if (slotType === "motorcycle") {
    return "motorcycle";
  }
  if (slotType === "regular" || slotType === "pwd") {
    return "car";
  }
  return null;
}

export function ReservationVehicleLink({
  reservationCode,
  slotType,
  vehicles,
  onLinked,
}: {
  reservationCode: string;
  slotType: AttendantLookupRecord["slotType"];
  vehicles: AttendantLookupRecord["availableVehicles"];
  onLinked: (vehicle: VehicleDetails) => void;
}) {
  const expectedType = slotVehicleType(slotType);
  const compatibleVehicles = vehicles.filter(
    (vehicle) => !expectedType || vehicle.vehicleType === expectedType,
  );
  const [mode, setMode] = useState<"existing" | "register">(
    compatibleVehicles.length > 0 ? "existing" : "register",
  );
  const [selectedVehiclePlate, setSelectedVehiclePlate] = useState(
    compatibleVehicles[0]?.plate ?? "",
  );
  const [plate, setPlate] = useState("");
  const [vehicleType, setVehicleType] = useState<"car" | "motorcycle">(
    expectedType ?? "car",
  );
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");

    startTransition(async () => {
      const result = await linkAttendantReservationVehicleAction({
        reservationCode,
        mode,
        plate:
          mode === "existing"
            ? compatibleVehicles.find(
                (vehicle) => vehicle.plate === selectedVehiclePlate,
              )?.plate ?? ""
            : plate,
        vehicleType:
          mode === "existing"
            ? compatibleVehicles.find(
                (vehicle) => vehicle.plate === selectedVehiclePlate,
              )?.vehicleType ?? vehicleType
            : vehicleType,
      });

      setMessage(result.message);
      if (result.status === "success") {
        onLinked(result.vehicle);
      }
    });
  }

  return (
    <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
      <h3 className="font-bold text-amber-950">No vehicle is linked</h3>
      <p className="mt-1 text-sm text-amber-900">
        Pick a vehicle registered to this customer or register one now. The
        vehicle must fit the reserved slot.
      </p>

      <div aria-label="Vehicle linking option" className="mt-3 flex gap-2" role="tablist">
        {(["existing", "register"] as const).map((option) => (
          <button
            aria-selected={mode === option}
            className={`min-h-11 flex-1 rounded-lg px-3 text-sm font-semibold ${
              mode === option
                ? "bg-amber-900 text-white"
                : "border border-amber-300 bg-white text-amber-950"
            }`}
            key={option}
            onClick={() => {
              setMode(option);
              setMessage("");
            }}
            role="tab"
            type="button"
          >
            {option === "existing" ? "Choose registered" : "Register vehicle"}
          </button>
        ))}
      </div>

      <form className="mt-3 space-y-3" onSubmit={submit}>
        {mode === "existing" ? (
          compatibleVehicles.length > 0 ? (
            <label className="block text-sm font-semibold text-slate-800">
              Customer&apos;s vehicle
              <select
                className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal"
                onChange={(event) =>
                  setSelectedVehiclePlate(event.target.value)
                }
                required
                value={selectedVehiclePlate}
              >
                {compatibleVehicles.map((vehicle) => (
                  <option key={vehicle.plate} value={vehicle.plate}>
                    {vehicle.plate} ·{" "}
                    {vehicle.vehicleType === "car" ? "Car" : "Motorcycle"}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="text-sm text-slate-700">
              No compatible registered vehicle is available. Register the
              vehicle at check-in instead.
            </p>
          )
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-slate-800">
              Plate number
              <input
                autoCapitalize="characters"
                className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal uppercase"
                maxLength={20}
                minLength={2}
                onChange={(event) => setPlate(event.target.value.toUpperCase())}
                pattern="[A-Z0-9 -]{2,20}"
                placeholder="ABC 1234"
                required
                value={plate}
              />
            </label>
            <label className="block text-sm font-semibold text-slate-800">
              Vehicle type
              <select
                className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal"
                onChange={(event) => {
                  setVehicleType(
                    event.target.value === "motorcycle" ? "motorcycle" : "car",
                  );
                }}
                required
                value={vehicleType}
              >
                {(!expectedType || expectedType === "car") && (
                  <option value="car">Car</option>
                )}
                {(!expectedType || expectedType === "motorcycle") && (
                  <option value="motorcycle">Motorcycle</option>
                )}
              </select>
            </label>
          </div>
        )}

        <button
          className="min-h-12 w-full rounded-lg bg-amber-900 px-4 font-bold text-white hover:bg-amber-950 disabled:cursor-wait disabled:opacity-60 sm:w-auto"
          disabled={
            isPending ||
            (mode === "existing" && compatibleVehicles.length === 0)
          }
          type="submit"
        >
          {isPending ? "Linking vehicle..." : "Link vehicle"}
        </button>
      </form>

      {message && (
        <p
          className={`mt-3 text-sm font-medium ${
            message === "Vehicle linked to the reservation."
              ? "text-emerald-800"
              : "text-rose-800"
          }`}
          role={message === "Vehicle linked to the reservation." ? "status" : "alert"}
        >
          {message}
        </p>
      )}
    </section>
  );
}
