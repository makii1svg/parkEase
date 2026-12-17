import { Suspense } from "react";
import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";
import { AttendantTerminal } from "../terminal";

export default function AttendantCheckOutPage() {
  return (
    <main className="h-full overflow-hidden bg-slate-50 px-4 py-5 sm:px-8">
      <section className="mx-auto h-full max-w-5xl">
        <Suspense
          fallback={
            <p className="rounded-xl bg-white p-6 text-sm text-slate-600" role="status">
              Loading check-out...
            </p>
          }
        >
          <CheckOutFeature />
        </Suspense>
      </section>
    </main>
  );
}

async function CheckOutFeature() {
  await connection();
  await requireRole("attendant");

  return (
    <AttendantTerminal
      locations={[]}
      mode="check-out"
      todayReservations={[]}
    />
  );
}
