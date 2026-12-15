"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ReportData } from "../../../lib/report-types";

const phpFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
});

type TabKey =
  | "charts"
  | "daily"
  | "monthly"
  | "occupancy"
  | "peak"
  | "vehicles"
  | "utilization"
  | "location";

const tabs: Array<{ key: TabKey; label: string }> = [
  { key: "charts", label: "Charts" },
  { key: "daily", label: "Daily revenue" },
  { key: "monthly", label: "Monthly revenue" },
  { key: "occupancy", label: "Occupancy" },
  { key: "peak", label: "Peak hours" },
  { key: "vehicles", label: "Vehicle types" },
  { key: "utilization", label: "Slot utilization" },
  { key: "location", label: "Revenue by location" },
];

export function ReportTabs({ data }: { data: ReportData }) {
  const [active, setActive] = useState<TabKey>("charts");

  return (
    <section className="mt-5 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex gap-1 overflow-x-auto border-b border-slate-100 p-2">
        {tabs.map((tab) => (
          <button
            aria-current={active === tab.key ? "page" : undefined}
            className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold ${
              active === tab.key
                ? "bg-blue-700 text-white"
                : "text-slate-700 hover:bg-slate-100"
            }`}
            key={tab.key}
            onClick={() => setActive(tab.key)}
            type="button"
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {active === "charts" ? (
          <div className="grid gap-4 xl:grid-cols-2">
            <ChartPanel title="Daily revenue">
              <ResponsiveContainer height="100%" width="100%">
                <LineChart data={data.dailyRevenue}>
                  <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(value) =>
                      phpFormatter.format(Number(value))
                    }
                  />
                  <Line
                    dataKey="revenuePhp"
                    stroke="#2563eb"
                    strokeWidth={3}
                    type="monotone"
                  />
                </LineChart>
              </ResponsiveContainer>
            </ChartPanel>
            <ChartPanel title="Revenue by location">
              <ResponsiveContainer height="100%" width="100%">
                <BarChart data={data.revenueByLocation}>
                  <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                  <XAxis dataKey="locationCode" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(value) =>
                      phpFormatter.format(Number(value))
                    }
                  />
                  <Bar dataKey="revenuePhp" fill="#2563eb" />
                </BarChart>
              </ResponsiveContainer>
            </ChartPanel>
            <ChartPanel title="Occupancy">
              <ResponsiveContainer height="100%" width="100%">
                <BarChart data={data.occupancy}>
                  <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                  <XAxis dataKey="locationCode" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="occupied" fill="#e11d48" />
                  <Bar dataKey="available" fill="#059669" />
                </BarChart>
              </ResponsiveContainer>
            </ChartPanel>
            <ChartPanel title="Peak entry hours">
              <ResponsiveContainer height="100%" width="100%">
                <BarChart data={data.peakHours}>
                  <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                  <XAxis dataKey="hour" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="entries" fill="#0f766e" />
                </BarChart>
              </ResponsiveContainer>
            </ChartPanel>
          </div>
        ) : active === "daily" ? (
          <ReportTable
            headers={["Date", "Revenue", "Payments"]}
            rows={data.dailyRevenue.map((row) => [
              row.date,
              phpFormatter.format(row.revenuePhp),
              row.paymentCount,
            ])}
          />
        ) : active === "monthly" ? (
          <ReportTable
            headers={["Month", "Revenue", "Payments"]}
            rows={data.monthlyRevenue.map((row) => [
              row.month,
              phpFormatter.format(row.revenuePhp),
              row.paymentCount,
            ])}
          />
        ) : active === "occupancy" ? (
          <ReportTable
            headers={["Location", "Available", "Reserved", "Occupied", "Maintenance"]}
            rows={data.occupancy.map((row) => [
              `${row.locationCode} · ${row.locationName}`,
              row.available,
              row.reserved,
              row.occupied,
              row.maintenance,
            ])}
          />
        ) : active === "peak" ? (
          <ReportTable
            headers={["Hour", "Entries"]}
            rows={data.peakHours
              .filter((row) => row.entries > 0)
              .map((row) => [row.hour, row.entries])}
          />
        ) : active === "vehicles" ? (
          <ReportTable
            headers={["Vehicle type", "Reservations"]}
            rows={data.vehicleTypes
              .filter((row) => row.count > 0)
              .map((row) => [row.vehicleType, row.count])}
          />
        ) : active === "utilization" ? (
          <ReportTable
            headers={["Location", "Slots", "Reservations", "Utilization"]}
            rows={data.slotUtilization.map((row) => [
              `${row.locationCode} · ${row.locationName}`,
              row.slotCount,
              row.reservationCount,
              `${row.utilizationPercent}%`,
            ])}
          />
        ) : (
          <ReportTable
            headers={["Location", "Revenue", "Payments"]}
            rows={data.revenueByLocation.map((row) => [
              `${row.locationCode} · ${row.locationName}`,
              phpFormatter.format(row.revenuePhp),
              row.paymentCount,
            ])}
          />
        )}
      </div>
    </section>
  );
}

function ChartPanel({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <article className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <h2 className="font-semibold text-slate-950">{title}</h2>
      <div className="mt-3 h-64">{children}</div>
    </article>
  );
}

function ReportTable({
  headers,
  rows,
}: {
  headers: string[];
  rows: Array<Array<string | number>>;
}) {
  if (rows.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-sm text-slate-600">
        No records for this report.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500">
          <tr>
            {headers.map((header) => (
              <th className="px-4 py-3" key={header}>
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, cellIndex) => (
                <td className="px-4 py-3 text-slate-700" key={cellIndex}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
