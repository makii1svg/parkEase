"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { signOutAction } from "../../app/auth/actions";
import type { UserRole } from "../../lib/database.types";

type NavigationItem = {
  label: string;
  href: string;
  icon:
    | "dashboard"
    | "location"
    | "slots"
    | "today"
    | "scan"
    | "entry"
    | "exit"
    | "payment"
    | "home"
    | "reservation"
    | "vehicle"
    | "rates"
    | "settings"
    | "users"
    | "activity"
    | "sessions"
    | "reports";
};

const navigationByRole: Record<UserRole, NavigationItem[]> = {
  admin: [
    { label: "Dashboard", href: "/admin", icon: "dashboard" },
    { label: "Locations", href: "/admin/locations", icon: "location" },
    { label: "Slots", href: "/admin/slots", icon: "slots" },
    { label: "Rates", href: "/admin/rates", icon: "rates" },
    { label: "Reservations", href: "/admin/reservations", icon: "reservation" },
    { label: "Sessions", href: "/admin/sessions", icon: "sessions" },
    { label: "Payments", href: "/admin/payments", icon: "payment" },
    { label: "Vehicles", href: "/admin/vehicles", icon: "vehicle" },
    { label: "Users", href: "/admin/users", icon: "users" },
    { label: "Activity logs", href: "/admin/logs", icon: "activity" },
    { label: "Reports", href: "/admin/reports", icon: "reports" },
    { label: "Settings", href: "/admin/settings", icon: "settings" },
  ],
  attendant: [
    { label: "Today", href: "/attendant", icon: "today" },
    { label: "Scan", href: "/attendant/scan", icon: "scan" },
    { label: "Check-in", href: "/attendant/check-in", icon: "entry" },
    { label: "Check-out", href: "/attendant/check-out", icon: "exit" },
    { label: "Payments", href: "/attendant/payments", icon: "payment" },
  ],
  customer: [
    { label: "Home", href: "/customer", icon: "home" },
    { label: "Locations", href: "/customer/locations", icon: "location" },
    { label: "My vehicles", href: "/customer/vehicles", icon: "vehicle" },
    { label: "Reservations", href: "/customer/reservations", icon: "reservation" },
    { label: "Current parking", href: "/customer/parking", icon: "sessions" },
    { label: "History", href: "/customer/history", icon: "activity" },
    { label: "Profile", href: "/customer/profile", icon: "users" },
  ],
};

const roleLabels: Record<UserRole, string> = {
  admin: "Administrator",
  attendant: "Attendant",
  customer: "Customer",
};

function NavigationIcon({ name }: { name: NavigationItem["icon"] }) {
  const paths: Record<NavigationItem["icon"], ReactNode> = {
    dashboard: (
      <>
        <rect height="7" width="7" x="3" y="3" />
        <rect height="7" width="7" x="14" y="3" />
        <rect height="7" width="7" x="3" y="14" />
        <rect height="7" width="7" x="14" y="14" />
      </>
    ),
    location: (
      <>
        <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
        <circle cx="12" cy="10" r="2.5" />
      </>
    ),
    slots: (
      <>
        <rect height="6" rx="1" width="6" x="4" y="4" />
        <rect height="6" rx="1" width="6" x="14" y="4" />
        <rect height="6" rx="1" width="6" x="4" y="14" />
        <rect height="6" rx="1" width="6" x="14" y="14" />
      </>
    ),
    today: (
      <>
        <rect height="16" rx="2" width="18" x="3" y="5" />
        <path d="M16 3v4M8 3v4M3 11h18" />
      </>
    ),
    scan: (
      <>
        <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10M7 9h2m2 6h2m2-6h2" />
      </>
    ),
    entry: <path d="M10 17l5-5-5-5M15 12H3m9-9h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" />,
    exit: <path d="M14 17l-5-5 5-5M9 12h12M15 3H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7" />,
    payment: (
      <>
        <rect height="15" rx="2" width="18" x="3" y="5" />
        <path d="M3 10h18m-14 5h4" />
      </>
    ),
    home: <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-6v-7h-4v7H4a1 1 0 0 1-1-1Z" />,
    reservation: (
      <>
        <rect height="18" rx="2" width="16" x="4" y="3" />
        <path d="M8 8h8M8 12h8M8 16h5" />
      </>
    ),
    vehicle: (
      <>
        <path d="M5 11 7 6h10l2 5" />
        <path d="M3 11h18v7H3zM6 18v2m12-2v2" />
        <circle cx="7" cy="14.5" r="1" />
        <circle cx="17" cy="14.5" r="1" />
      </>
    ),
    rates: <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />,
    settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.6.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.6-.9l-1.7.7-1.4-2.4L7.5 15a7 7 0 0 1 0-1.9L6.1 12l1.4-2.4 1.7.7a8 8 0 0 1 1.6-.9l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.6.9l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1-.1 1.9Z" />
      </>
    ),
    users: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 21v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m3 10v-2a6 6 0 0 0-3-5.2" />
      </>
    ),
    activity: (
      <>
        <path d="M3 12h4l2-7 4 14 2-7h6" />
      </>
    ),
    sessions: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    reports: (
      <>
        <path d="M4 19V9m5 10V5m5 14v-7m5 7V3" />
        <path d="M2 19h20" />
      </>
    ),
  };

  return (
    <svg
      aria-hidden="true"
      className="h-5 w-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
    >
      {paths[name]}
    </svg>
  );
}

export function RoleSidebar({
  children,
  fullName,
  role,
}: {
  children: ReactNode;
  fullName: string;
  role: UserRole;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) {
      return;
    }

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileOpen]);

  return (
    <div
      className={`h-dvh overflow-hidden bg-slate-50 ${collapsed ? "md:pl-20" : "md:pl-64"}`}
    >
      <header className="sticky top-0 z-40 flex h-14 items-center gap-3 bg-[#0B1F3A] px-4 text-white shadow md:hidden">
        <button
          aria-controls="role-navigation"
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
          className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          onClick={() => setMobileOpen((open) => !open)}
          type="button"
        >
          <svg aria-hidden="true" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            {mobileOpen ? <path d="m6 6 12 12M18 6 6 18" /> : <path d="M4 6h16M4 12h16M4 18h16" />}
          </svg>
        </button>
        <span className="font-bold tracking-[0.14em]">PARKWISE</span>
      </header>

      {mobileOpen && (
        <button
          aria-label="Close navigation"
          className="fixed inset-0 z-40 bg-slate-950/60 md:hidden"
          onClick={() => setMobileOpen(false)}
          type="button"
        />
      )}

      <aside
        aria-label={`${roleLabels[role]} sidebar`}
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-[#0B1F3A] text-slate-100 shadow-xl transition-[transform,width] duration-200 md:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        } ${mobileOpen ? "visible" : "invisible"} md:visible ${
          collapsed ? "md:w-20" : "md:w-64"
        }`}
        id="role-navigation"
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
          <span className={`font-bold tracking-[0.14em] ${collapsed ? "md:hidden" : ""}`}>
            PARKWISE
          </span>
          <button
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden h-9 w-9 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:flex"
            onClick={() => setCollapsed((value) => !value)}
            type="button"
          >
            <svg aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path d={collapsed ? "m9 18 6-6-6-6" : "m15 18-6-6 6-6"} />
            </svg>
          </button>
        </div>

        <nav aria-label={`${roleLabels[role]} navigation`} className="flex-1 space-y-1 overflow-y-auto p-3">
          {navigationByRole[role].map((item) => {
            const active = pathname === item.href;

            return (
              <Link
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                  active
                    ? "bg-blue-600 text-white"
                    : "text-slate-200 hover:bg-white/10 hover:text-white"
                }`}
                href={item.href}
                key={`${item.label}-${item.href}`}
                onClick={() => setMobileOpen(false)}
                title={collapsed ? item.label : undefined}
              >
                <NavigationIcon name={item.icon} />
                <span className={collapsed ? "md:hidden" : ""}>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4">
          <p className={`truncate text-sm font-semibold text-white ${collapsed ? "md:hidden" : ""}`}>
            {fullName}
          </p>
          <p className={`mt-0.5 text-xs text-slate-300 ${collapsed ? "md:hidden" : ""}`}>
            {roleLabels[role]}
          </p>
          <form action={signOutAction} className="mt-3">
            <button
              className="flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-slate-200 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              title={collapsed ? "Sign out" : undefined}
              type="submit"
            >
              <svg aria-hidden="true" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24">
                <path d="M10 17l5-5-5-5M15 12H3m9-9h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" />
              </svg>
              <span className={collapsed ? "md:hidden" : ""}>Sign out</span>
            </button>
          </form>
        </div>
      </aside>

      <div className="role-content h-[calc(100dvh-3.5rem)] overflow-hidden md:h-dvh">
        {children}
      </div>
    </div>
  );
}
