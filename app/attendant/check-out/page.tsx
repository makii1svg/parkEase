import { connection } from "next/server";
import { requireRole } from "../../../lib/auth";
import { AttendantTerminal } from "../terminal";

export default async function AttendantCheckOutPage() {
  await connection();
  await requireRole("attendant");

  return (
    <main className="h-full overflow-hidden bg-slate-50 px-4 py-5 sm:px-8">
      <section className="mx-auto h-full max-w-5xl">
        <AttendantTerminal
          locations={[]}
          mode="check-out"
          todayReservations={[]}
        />
      </section>
    </main>
  );
}
