import { Suspense, type ReactNode } from "react";
import { RoleGate } from "../../components/auth/role-gate";

export const instant = false;

export default function AttendantLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <p className="p-6 text-sm text-slate-600" role="status">
          Checking access...
        </p>
      }
    >
      <RoleGate role="attendant">{children}</RoleGate>
    </Suspense>
  );
}
