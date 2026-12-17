"use client";

import { useEffect, useState } from "react";

const durationFormatter = new Intl.NumberFormat("en-PH", {
  maximumFractionDigits: 0,
});

const currencyFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function ParkingTimer({
  entryAt,
  hourlyRatePhp,
  compact = false,
}: {
  entryAt: string;
  hourlyRatePhp: number;
  compact?: boolean;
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
  const duration = `${durationFormatter.format(hours)}:${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
  const billableHours = Math.max(1, Math.ceil(seconds / 3600));
  const estimate = billableHours * hourlyRatePhp;

  if (compact) {
    return (
      <div className="mt-2 grid grid-cols-2 items-end gap-2">
        <div className="min-w-0">
          <p className="text-xs text-slate-500">Time parked</p>
          <p className="truncate text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
            {duration}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-xs text-slate-500">Estimated fee</p>
          <p className="truncate text-sm font-semibold text-slate-900 sm:text-base">
            {currencyFormatter.format(estimate)}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <div className="rounded-xl bg-indigo-50 p-4">
        <p className="text-xs font-semibold uppercase text-indigo-700">
          Running time
        </p>
        <p className="mt-2 text-2xl font-bold text-indigo-950">{duration}</p>
      </div>
      <div className="rounded-xl bg-slate-100 p-4">
        <p className="text-xs font-semibold uppercase text-slate-600">
          Estimated fee
        </p>
        <p className="mt-2 text-2xl font-bold text-slate-950">
          {currencyFormatter.format(estimate)}
        </p>
      </div>
    </div>
  );
}
