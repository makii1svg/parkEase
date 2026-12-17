import { Suspense } from "react";
import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";
import { createClient } from "../../../lib/supabase/server";
import { AttendantTerminal } from "../terminal";

export default function AttendantPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string | string[] }>;
}) {
  return (
    <main className="h-full overflow-hidden bg-slate-50 px-4 py-5 sm:px-8">
      <section className="mx-auto h-full max-w-5xl">
        <Suspense
          fallback={
            <p className="rounded-xl bg-white p-6 text-sm text-slate-600" role="status">
              Loading payments...
            </p>
          }
        >
          <PaymentsFeature searchParams={searchParams} />
        </Suspense>
      </section>
    </main>
  );
}

async function PaymentsFeature({
  searchParams,
}: {
  searchParams: Promise<{ code?: string | string[] }>;
}) {
  await connection();
  await requireRole("attendant");
  const query = await searchParams;
  const initialPaymentCode = Array.isArray(query.code)
    ? query.code[0]
    : query.code;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_attendant_today_payments");

  if (error) {
    console.error("Could not load attendant daily payments:", error);
    return (
      <p
        className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-950"
        role="alert"
      >
        Today&apos;s payment list could not be loaded. Refresh the page or try again later.
      </p>
    );
  }

  const todayPayments = data.map((payment) => ({
    id: payment.payment_id,
    plate: payment.plate,
    locationName: payment.location_name,
    slotCode: payment.slot_code,
    amountPhp: payment.amount_php,
    method: payment.method,
    paidAt: payment.paid_at,
  }));

  return (
    <AttendantTerminal
      locations={[]}
      mode="payments"
      initialPaymentCode={initialPaymentCode}
      todayPayments={todayPayments}
      todayReservations={[]}
    />
  );
}
