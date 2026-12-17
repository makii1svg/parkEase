import { Suspense } from "react";
import {
  CustomerDashboardData,
  CustomerDashboardSkeleton,
} from "./customer-dashboard";

export default function CustomerHomePage() {
  return (
    <main className="h-full min-h-0 overflow-hidden">
      <Suspense fallback={<CustomerDashboardSkeleton />}>
        <CustomerDashboardData />
      </Suspense>
    </main>
  );
}
