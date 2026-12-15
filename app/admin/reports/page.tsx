import Link from "next/link";
import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";
import { createClient } from "../../../lib/supabase/server";
import { createReportData, parseReportRange } from "./report-data";
import { ReportExportButtons } from "./report-export";
import { ReportTabs } from "./report-tabs";

const phpFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
});

const numberFormatter = new Intl.NumberFormat("en-PH");

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  await connection();
  await requireRole("admin");
  const params = await searchParams;
  const range = parseReportRange(params.from, params.to);
  const supabase = await createClient();
  const report = await createReportData(
    supabase,
    range.fromDate,
    range.toDate,
  );

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-700">
              PARKWISE · Administration
            </p>
            <h1 className="mt-2 text-2xl font-semibold text-slate-950 sm:text-3xl">
              Reports
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Real parking records for the selected Asia/Manila date range.
            </p>
          </div>
          <ReportExportButtons data={report} />
        </header>

        <form
          className="mt-6 flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4"
          method="get"
        >
          <label className="text-xs font-semibold text-slate-700">
            From
            <input
              className="mt-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              defaultValue={range.fromDate}
              name="from"
              required
              type="date"
            />
          </label>
          <label className="text-xs font-semibold text-slate-700">
            To
            <input
              className="mt-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              defaultValue={range.toDate}
              name="to"
              required
              type="date"
            />
          </label>
          <button
            className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
            type="submit"
          >
            Apply dates
          </button>
          <Link
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
            href="/admin/reports"
          >
            Reset
          </Link>
        </form>

        <section
          aria-label="Report summary"
          className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
        >
          <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-sm text-slate-600">Revenue</p>
            <p className="mt-2 text-2xl font-bold text-slate-950">
              {phpFormatter.format(report.summary.revenuePhp)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {numberFormatter.format(report.summary.paymentCount)} active payments
            </p>
          </article>
          <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-sm text-slate-600">Reservations</p>
            <p className="mt-2 text-2xl font-bold text-slate-950">
              {numberFormatter.format(report.summary.reservationCount)}
            </p>
            <p className="mt-1 text-xs text-slate-500">Created in range</p>
          </article>
          <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-sm text-slate-600">Entries</p>
            <p className="mt-2 text-2xl font-bold text-slate-950">
              {numberFormatter.format(report.summary.entryCount)}
            </p>
            <p className="mt-1 text-xs text-slate-500">In Asia/Manila time</p>
          </article>
          <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-sm text-slate-600">Occupied now</p>
            <p className="mt-2 text-2xl font-bold text-slate-950">
              {numberFormatter.format(report.summary.occupiedCount)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              of {numberFormatter.format(report.summary.totalSlotCount)} slots
            </p>
          </article>
        </section>

        <ReportTabs data={report} />
      </div>
    </main>
  );
}
