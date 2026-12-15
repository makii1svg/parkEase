"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type AnalyticsChartData = {
  periodLabel: string;
  revenue: Array<{ day: string; amountPhp: number }>;
  reservationsByLocation: Array<{
    code: string;
    name: string;
    count: number;
  }>;
  peakHours: Array<{ hour: string; entries: number }>;
  occupancyByLocation: Array<{
    code: string;
    name: string;
    available: number;
    reserved: number;
    occupied: number;
    maintenance: number;
  }>;
  summary: {
    revenuePhp: number;
    paymentCount: number;
    reservationCount: number;
    entryCount: number;
    occupiedCount: number;
    reservedCount: number;
    availableCount: number;
    todayRevenuePhp: number;
    todayPaymentCount: number;
    totalSlotCount: number;
    occupancyPercent: number | null;
  };
};

const phpFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
});

const numberFormatter = new Intl.NumberFormat("en-PH");

function formatDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, date, 12)));
}

function ChartPanel({
  title,
  description,
  empty,
  children,
}: {
  title: string;
  description: string;
  empty: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <h3 className="font-semibold text-slate-950">{title}</h3>
      <p className="mt-1 text-sm text-slate-600">{description}</p>
      {empty ? (
        <p className="mt-5 flex min-h-56 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 text-center text-sm text-slate-600">
          No records for this chart in the selected period.
        </p>
      ) : (
        <div className="mt-4 h-64 min-w-0 sm:h-72" role="img" aria-label={title}>
          {children}
        </div>
      )}
    </section>
  );
}

export function AnalyticsCharts({ data }: { data: AnalyticsChartData }) {
  const { summary } = data;

  return (
    <section aria-labelledby="analytics-heading" className="mt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-800">
            Performance
          </p>
          <h2
            className="mt-1 text-xl font-semibold text-slate-950"
            id="analytics-heading"
          >
            Parking analytics
          </h2>
        </div>
        <p className="text-sm text-slate-600">{data.periodLabel}</p>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-medium text-slate-600">Total slots</h3>
          <p className="mt-2 text-2xl font-bold text-slate-950">
            {numberFormatter.format(summary.totalSlotCount)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Across configured locations
          </p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-medium text-slate-600">Available slots</h3>
          <p className="mt-2 text-2xl font-bold text-slate-950">
            {numberFormatter.format(summary.availableCount)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Ready for parking</p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-medium text-slate-600">Occupied slots</h3>
          <p className="mt-2 text-2xl font-bold text-slate-950">
            {numberFormatter.format(summary.occupiedCount)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {summary.occupancyPercent === null
              ? "No slot data"
              : `${summary.occupancyPercent}% occupancy`}
          </p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-medium text-slate-600">
            Today&apos;s revenue
          </h3>
          <p className="mt-2 text-2xl font-bold text-slate-950">
            {phpFormatter.format(summary.todayRevenuePhp)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {numberFormatter.format(summary.todayPaymentCount)} active payments
          </p>
        </article>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <ChartPanel
          description="Payments recorded by day. Amounts are taken from real payment records."
          empty={data.revenue.length === 0}
          title="Revenue"
        >
          <ResponsiveContainer height="100%" width="100%">
            <LineChart
              accessibilityLayer
              data={data.revenue}
              margin={{ top: 8, right: 12, bottom: 4, left: 8 }}
            >
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
              <XAxis
                axisLine={false}
                dataKey="day"
                minTickGap={20}
                tick={{ fill: "#475569", fontSize: 12 }}
                tickFormatter={formatDay}
                tickLine={false}
              />
              <YAxis
                axisLine={false}
                tick={{ fill: "#475569", fontSize: 12 }}
                tickFormatter={(value: number) =>
                  phpFormatter.format(value).replace(".00", "")
                }
                tickLine={false}
                width={76}
              />
              <Tooltip
                formatter={(value) => [
                  phpFormatter.format(Number(value)),
                  "Revenue",
                ]}
                labelFormatter={(label) => formatDay(String(label))}
              />
              <Line
                activeDot={{ r: 5 }}
                dataKey="amountPhp"
                name="Revenue"
                stroke="#0e7490"
                strokeWidth={3}
                type="monotone"
              />
            </LineChart>
          </ResponsiveContainer>
        </ChartPanel>

        <section
          aria-labelledby="occupancy-cards-heading"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
        >
          <h3
            className="font-semibold text-slate-950"
            id="occupancy-cards-heading"
          >
            Occupancy by location
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Current live slot states for every configured location.
          </p>
          {data.occupancyByLocation.length === 0 ? (
            <p className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-sm text-slate-600">
              No locations configured.
            </p>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {data.occupancyByLocation.map((location) => {
                const total =
                  location.available +
                  location.reserved +
                  location.occupied +
                  location.maintenance;
                const occupancyPercent =
                  total === 0
                    ? null
                    : Math.round((location.occupied / total) * 1000) / 10;
                return (
                  <article
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                    key={location.code}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-950">
                          {location.name}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {location.code}
                        </p>
                      </div>
                      <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800">
                        {occupancyPercent === null
                          ? "No slots"
                          : `${occupancyPercent}% occupied`}
                      </span>
                    </div>
                    <dl className="mt-4 grid grid-cols-2 gap-2 text-xs">
                      <div><dt className="text-slate-500">Available</dt><dd className="mt-1 font-semibold text-emerald-800">{location.available}</dd></div>
                      <div><dt className="text-slate-500">Reserved</dt><dd className="mt-1 font-semibold text-amber-800">{location.reserved}</dd></div>
                      <div><dt className="text-slate-500">Occupied</dt><dd className="mt-1 font-semibold text-rose-800">{location.occupied}</dd></div>
                      <div><dt className="text-slate-500">Maintenance</dt><dd className="mt-1 font-semibold text-slate-700">{location.maintenance}</dd></div>
                    </dl>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <ChartPanel
          description="Live slot states across each configured location."
          empty={data.occupancyByLocation.length === 0}
          title="Occupancy by location"
        >
          <ResponsiveContainer height="100%" width="100%">
            <BarChart
              accessibilityLayer
              data={data.occupancyByLocation}
              margin={{ top: 8, right: 12, bottom: 4, left: 0 }}
            >
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
              <XAxis
                axisLine={false}
                dataKey="code"
                tick={{ fill: "#475569", fontSize: 12 }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                axisLine={false}
                tick={{ fill: "#475569", fontSize: 12 }}
                tickLine={false}
              />
              <Tooltip />
              <Legend />
              <Bar
                dataKey="available"
                fill="#059669"
                name="Available"
                stackId="slots"
              />
              <Bar
                dataKey="reserved"
                fill="#d97706"
                name="Reserved"
                stackId="slots"
              />
              <Bar
                dataKey="occupied"
                fill="#be123c"
                name="Occupied"
                stackId="slots"
              />
              <Bar
                dataKey="maintenance"
                fill="#64748b"
                name="Maintenance"
                stackId="slots"
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>

        <ChartPanel
          description="Reservations grouped by location, based on their creation time."
          empty={data.reservationsByLocation.length === 0}
          title="Reservations per location"
        >
          <ResponsiveContainer height="100%" width="100%">
            <BarChart
              accessibilityLayer
              data={data.reservationsByLocation}
              margin={{ top: 8, right: 12, bottom: 4, left: 0 }}
            >
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
              <XAxis
                axisLine={false}
                dataKey="code"
                tick={{ fill: "#475569", fontSize: 12 }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                axisLine={false}
                tick={{ fill: "#475569", fontSize: 12 }}
                tickLine={false}
              />
              <Tooltip
                formatter={(value) => [
                  numberFormatter.format(Number(value)),
                  "Reservations",
                ]}
                labelFormatter={(code) =>
                  data.reservationsByLocation.find(
                    (location) => location.code === String(code),
                  )?.name ?? String(code)
                }
              />
              <Bar
                dataKey="count"
                fill="#0e7490"
                name="Reservations"
                radius={[5, 5, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>

        <ChartPanel
          description="Entry confirmations grouped by hour of day in Asia/Manila."
          empty={summary.entryCount === 0}
          title="Peak entry hours"
        >
          <ResponsiveContainer height="100%" width="100%">
            <BarChart
              accessibilityLayer
              data={data.peakHours}
              margin={{ top: 8, right: 12, bottom: 4, left: 0 }}
            >
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
              <XAxis
                axisLine={false}
                dataKey="hour"
                interval={2}
                tick={{ fill: "#475569", fontSize: 12 }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                axisLine={false}
                tick={{ fill: "#475569", fontSize: 12 }}
                tickLine={false}
              />
              <Tooltip
                formatter={(value) => [
                  numberFormatter.format(Number(value)),
                  "Entries",
                ]}
                labelFormatter={(hour) => `${String(hour)} (Asia/Manila)`}
              />
              <Bar
                dataKey="entries"
                fill="#0e7490"
                name="Entries"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Revenue is based on recorded payments. Occupancy is a current snapshot;
        revenue, reservations, and entry-hour activity use the period shown.
      </p>
    </section>
  );
}
