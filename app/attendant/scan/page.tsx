import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireRole } from "../../../lib/auth";

export default function AttendantScanPage() {
  return (
    <Suspense
      fallback={
        <p className="p-6 text-sm text-slate-600" role="status">
          Opening check-in...
        </p>
      }
    >
      <LegacyScanRedirect />
    </Suspense>
  );
}

async function LegacyScanRedirect(): Promise<never> {
  await connection();
  await requireRole("attendant");
  return redirect("/attendant/check-in");
}
