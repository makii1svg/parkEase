"use client";

import Link from "next/link";

type ReservationFiltersProps = {
  filters: {
    status: string;
    location: string;
    date: string;
    vehicleType: string;
    slotType: string;
  };
  locations: Array<{ id: string; name: string }>;
};

const selectClassName =
  "mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

export function ReservationFilters({
  filters,
  locations,
}: ReservationFiltersProps) {
  return (
    <>
      <form
        action="/admin/reservations"
        className="mt-6 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5"
        method="get"
        onChange={(event) => event.currentTarget.requestSubmit()}
      >
        <label className="text-xs font-semibold text-slate-700">
          Status
          <select className={selectClassName} defaultValue={filters.status} name="status">
            <option value="">All</option>
            <option value="reserved">Reserved</option>
            <option value="occupied">Occupied</option>
            <option value="awaiting_payment">Awaiting payment</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
            <option value="expired">Expired</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Location
          <select className={selectClassName} defaultValue={filters.location} name="location">
            <option value="">All</option>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Date
          <select className={selectClassName} defaultValue={filters.date} name="date">
            <option value="all">All time</option>
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="last7days">Last 7 days</option>
            <option value="thismonth">This month</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Vehicle type
          <select
            className={selectClassName}
            name="vehicleType"
            defaultValue={filters.vehicleType}
          >
            <option value="">All</option>
            <option value="car">Car</option>
            <option value="motorcycle">Motorcycle</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Slot type
          <select
            className={selectClassName}
            name="slotType"
            defaultValue={filters.slotType}
          >
            <option value="">All</option>
            <option value="regular">Regular</option>
            <option value="motorcycle">Motorcycle</option>
            <option value="pwd">PWD</option>
          </select>
        </label>
      </form>
      <Link
        className="mt-3 inline-flex rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
        href="/admin/reservations"
      >
        Clear
      </Link>
    </>
  );
}
