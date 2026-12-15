"use client";

import { useEffect, useState } from "react";

const durationFormatter = new Intl.NumberFormat("en-PH", {
  maximumFractionDigits: 0,
});

export function ParkingTimer({
  entryAt,
  hourlyRatePhp,
}: {
  entryAt: string;
  hourlyRatePhp: number;
}) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  const seconds = Math.max(
    0,
    Math.floor((now - new Date(entryAt).getTime()) / 1000),
  );
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  const billableHours = Math.max(1, Math.ceil(seconds / 3600));
  const estimate = billableHours * hourlyRatePhp;

  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <div className="rounded-xl bg-indigo-50 p-4">
        <p className="text-xs font-semibold uppercase text-indigo-700">
          Running time
        </p>
        <p className="mt-2 text-2xl font-bold text-indigo-950">
          {durationFormatter.format(hours)}:
          {String(minutes).padStart(2, "0")}:
          {String(remainingSeconds).padStart(2, "0")}
        </p>
      </div>
      <div className="rounded-xl bg-slate-100 p-4">
        <p className="text-xs font-semibold uppercase text-slate-600">
          Estimated fee
        </p>
        <p className="mt-2 text-2xl font-bold text-slate-950">
          PHP {estimate.toFixed(2)}
        </p>
      </div>
    </div>
  );
}
