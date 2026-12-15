import Link from "next/link";
import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";
import { createClient } from "../../../lib/supabase/server";
import { ReplacePaymentForm } from "../replace-payment-form";
import { VoidPaymentForm } from "../void-payment-form";

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});

export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  await connection();
  await requireRole("admin");
  const params = await searchParams;
  const supabase = await createClient();
  const filter = ["active", "voided"].includes(params.filter ?? "")
    ? params.filter
    : "all";

  let query = supabase
    .from("payments")
    .select(
      "id, reservation_id, attendant_id, amount_php, method, reference, paid_at, voided_at, voided_by, void_reason, replacement_for_id",
    )
    .order("paid_at", { ascending: false });

  if (filter === "active") {
    query = query.is("voided_at", null);
  } else if (filter === "voided") {
    query = query.not("voided_at", "is", null);
  }

  const { data: payments, error: paymentsError } = await query;
  if (paymentsError) {
    throw new Error(`Could not load payments: ${paymentsError.message}`);
  }

  const reservationIds = [
    ...new Set(payments.map((payment) => payment.reservation_id)),
  ];
  const [reservationsResult, allPaymentsResult] = await Promise.all([
    reservationIds.length
      ? supabase
          .from("reservations")
          .select("id, slot_id, reservation_code, status")
          .in("id", reservationIds)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("payments")
      .select("reservation_id, voided_at")
      .is("voided_at", null),
  ]);
  if (reservationsResult.error) {
    throw new Error(
      `Could not load payment reservations: ${reservationsResult.error.message}`,
    );
  }
  if (allPaymentsResult.error) {
    throw new Error(
      `Could not load active payment status: ${allPaymentsResult.error.message}`,
    );
  }

  const slotIds = [
    ...new Set(reservationsResult.data.map((reservation) => reservation.slot_id)),
  ];
  const [slotsResult, locationsResult] = await Promise.all([
    slotIds.length
      ? supabase
          .from("slots")
          .select("id, code, location_id")
          .in("id", slotIds)
      : Promise.resolve({ data: [], error: null }),
    supabase.from("locations").select("id, name"),
  ]);
  if (slotsResult.error) {
    throw new Error(`Could not load payment slots: ${slotsResult.error.message}`);
  }
  if (locationsResult.error) {
    throw new Error(
      `Could not load payment locations: ${locationsResult.error.message}`,
    );
  }

  const reservationById = new Map(
    reservationsResult.data.map((reservation) => [reservation.id, reservation]),
  );
  const slotById = new Map(slotsResult.data.map((slot) => [slot.id, slot]));
  const locationById = new Map(
    locationsResult.data.map((location) => [location.id, location.name]),
  );
  const activeReservationIds = new Set(
    allPaymentsResult.data.map((payment) => payment.reservation_id),
  );

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <header>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-700">PARKWISE · Administration</p>
          <h1 className="mt-2 text-2xl font-semibold text-slate-950 sm:text-3xl">Payments</h1>
          <p className="mt-1 text-sm text-slate-600">Voided payments remain auditable and do not count as active revenue.</p>
        </header>

        <form className="mt-6 flex flex-wrap gap-3 rounded-2xl border border-slate-200 bg-white p-4" method="get">
          <label className="text-xs font-semibold text-slate-700">
            Payment state
            <select className="mt-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm" defaultValue={filter} name="filter">
              <option value="all">All payments</option>
              <option value="active">Active only</option>
              <option value="voided">Voided only</option>
            </select>
          </label>
          <button className="mt-5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white" type="submit">Filter</button>
          <Link className="mt-5 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700" href="/admin/payments">Clear</Link>
        </form>

        {payments.length === 0 ? (
          <p className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">No payments match this filter.</p>
        ) : (
          <section className="mt-6 space-y-4">
            {payments.map((payment) => {
              const reservation = reservationById.get(payment.reservation_id);
              const slot = reservation ? slotById.get(reservation.slot_id) : undefined;
              const locationName = slot
                ? locationById.get(slot.location_id) ?? "Unknown"
                : "Unknown";
              const isVoided = payment.voided_at !== null;

              return (
                <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" key={payment.id}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-semibold text-slate-950">{locationName} · {slot?.code ?? "Unknown slot"}</h2>
                      <p className="mt-1 break-all font-mono text-xs text-slate-500">{reservation?.reservation_code ?? "Unknown reservation"}</p>
                    </div>
                    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${isVoided ? "bg-rose-50 text-rose-800" : "bg-emerald-50 text-emerald-800"}`}>
                      {isVoided ? "Voided" : "Active"}
                    </span>
                  </div>
                  <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-4">
                    <div><dt className="text-slate-500">Amount</dt><dd className="mt-1 font-semibold text-slate-900">PHP {payment.amount_php.toFixed(2)}</dd></div>
                    <div><dt className="text-slate-500">Method</dt><dd className="mt-1 text-slate-900">{payment.method === "manual_card" ? "Manual card" : payment.method === "cash" ? "Cash" : "Other"}</dd></div>
                    <div><dt className="text-slate-500">Paid</dt><dd className="mt-1 text-slate-900">{dateFormatter.format(new Date(payment.paid_at))}</dd></div>
                    <div><dt className="text-slate-500">Reference</dt><dd className="mt-1 text-slate-900">{payment.reference ?? "None"}</dd></div>
                  </dl>
                  {isVoided ? (
                    <>
                      <p className="mt-3 text-xs text-slate-600">Void reason: {payment.void_reason ?? "No reason recorded"}</p>
                      {!activeReservationIds.has(payment.reservation_id) && reservation?.status === "awaiting_payment" && (
                        <ReplacePaymentForm voidedPaymentId={payment.id} />
                      )}
                    </>
                  ) : (
                    <VoidPaymentForm paymentId={payment.id} />
                  )}
                </article>
              );
            })}
          </section>
        )}
      </div>
    </main>
  );
}
