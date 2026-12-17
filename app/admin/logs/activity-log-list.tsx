"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Database } from "../../../lib/database.types";

type ActivityLog =
  Database["public"]["Tables"]["activity_logs"]["Row"];

type Actor = {
  user_id: string;
  full_name: string;
  email: string;
};

export type ActivityContext = {
  locationName?: string;
  locationCode?: string;
  slotCode?: string;
  plate?: string;
  amountPhp?: number;
};

type ActionType =
  | "payment"
  | "check-in"
  | "check-out"
  | "reservation"
  | "account"
  | "settings";

type ActivityLogListProps = {
  logs: ActivityLog[];
  actors: Actor[];
  contextByEntityId: Record<string, ActivityContext>;
};

const actionLabels: Record<ActionType, string> = {
  payment: "Payment",
  "check-in": "Check-in",
  "check-out": "Check-out",
  reservation: "Reservation",
  account: "Account",
  settings: "Settings",
};

const actionStyles: Record<ActionType, string> = {
  payment: "bg-emerald-50 text-emerald-800",
  "check-in": "bg-teal-50 text-teal-800",
  "check-out": "bg-cyan-50 text-cyan-800",
  reservation: "bg-amber-50 text-amber-800",
  account: "bg-violet-50 text-violet-800",
  settings: "bg-blue-50 text-blue-800",
};

const exactDateFormatter = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Manila",
});

const manilaDateFormatter = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Asia/Manila",
});

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== ""
    ? value
    : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : null;
}

function php(value: unknown): string {
  const amount = asNumber(value);
  return amount === null
    ? "₱0.00"
    : `₱${amount.toLocaleString("en-PH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
}

function personName(
  log: ActivityLog,
  actorById: Map<string, Actor>,
): string {
  const actor = log.actor_id
    ? actorById.get(log.actor_id)
    : undefined;
  return log.actor_name
    ?? actor?.full_name
    ?? "A PARKWISE user";
}

function roleLabel(role: string | null): string {
  if (role === "admin") {
    return "Admin";
  }
  if (role === "attendant") {
    return "Attendant";
  }
  if (role === "customer") {
    return "Customer";
  }
  return "PARKWISE user";
}

function actionType(log: ActivityLog): ActionType {
  if (
    log.action_type === "payment"
    || log.action_type === "check-in"
    || log.action_type === "check-out"
    || log.action_type === "reservation"
    || log.action_type === "account"
    || log.action_type === "settings"
  ) {
    return log.action_type;
  }

  if (log.action.startsWith("payment.")) {
    return "payment";
  }
  if (
    log.action.startsWith("checkin.")
    || log.action.startsWith("entry.")
  ) {
    return "check-in";
  }
  if (
    log.action.startsWith("checkout.")
    || log.action.startsWith("exit.")
  ) {
    return "check-out";
  }
  if (log.action.startsWith("reservation.")) {
    return "reservation";
  }
  if (
    log.action.startsWith("attendant.")
    || log.action.startsWith("profile.")
  ) {
    return "account";
  }
  return "settings";
}

function relatedRecords(log: ActivityLog): Record<string, unknown> {
  const related = log.related_records;
  if (Object.keys(related).length > 0) {
    return related;
  }
  return log.details;
}

function sentenceForLog(
  log: ActivityLog,
  actorById: Map<string, Actor>,
  contextByEntityId: Record<string, ActivityContext>,
): string {
  const person = personName(log, actorById);
  const role = roleLabel(log.actor_role);
  const subject = `${role} ${person}`;
  const context = log.entity_id
    ? contextByEntityId[log.entity_id] ?? {}
    : {};
  const related: Record<string, unknown> = {
    ...context,
    ...relatedRecords(log),
  };
  const plate = asString(related.plate) ?? asString(related.plateNumber);
  const slotCode =
    asString(related.slotCode) ?? asString(related.slot_code);
  const locationName =
    asString(related.locationName)
    ?? asString(related.location_name);
  const vehicleType =
    asString(related.vehicleType) ?? asString(related.vehicle_type);
  const place = [
    slotCode ? `slot ${slotCode}` : null,
    locationName,
  ].filter(Boolean).join(", ");
  const vehicle = plate ? `plate ${plate}` : "a vehicle";
  const type = actionType(log);

  if (type === "payment") {
    const amount =
      log.new_values.amountPhp
      ?? log.new_values.amount_php
      ?? log.new_values.ratePhp
      ?? related.amountPhp
      ?? related.amount_php;
    const amountText = php(amount);
    if (log.action === "payment.voided") {
      return `${subject} voided a payment of ${amountText} for ${vehicle}.`;
    }
    if (log.action === "payment.replaced") {
      return `${subject} recorded a replacement payment of ${amountText} for ${vehicle}.`;
    }
    return `${subject} recorded a payment of ${amountText} for ${vehicle}${place ? ` at ${place}` : ""}.`;
  }

  if (type === "check-in") {
    return `${subject} checked in ${vehicle}${place ? ` at ${place}` : ""}.`;
  }

  if (type === "check-out") {
    return `${subject} checked out ${vehicle}${place ? ` at ${place}` : ""}.`;
  }

  if (type === "reservation") {
    if (log.action === "reservation.vehicle_linked") {
      const customerName =
        asString(related.customerName) ?? "the customer";
      return `${subject} linked ${vehicle} to ${customerName}'s reservation${place ? ` for ${place}` : ""}.`;
    }
    if (log.action.includes("cancel")) {
      return `${subject} cancelled a reservation${place ? ` for ${place}` : ""}.`;
    }
    if (log.action.includes("created")) {
      return `${subject} created a reservation${place ? ` for ${place}` : ""}.`;
    }
    return `${subject} updated a reservation${place ? ` for ${place}` : ""}.`;
  }

  if (type === "account") {
    const accountName =
      asString(related.personName)
      ?? asString(related.full_name)
      ?? "a user";
    return `${subject} created an attendant account for ${accountName}.`;
  }

  if (log.action === "vehicle_rate.updated") {
    const oldRate =
      log.old_values.ratePhp
      ?? log.old_values.rate_php
      ?? related.oldRate;
    const newRate =
      log.new_values.ratePhp
      ?? log.new_values.rate_php
      ?? related.ratePhp
      ?? related.rate_php;
    const vehicleLabel =
      vehicleType === "car"
        ? "Car"
        : vehicleType === "motorcycle"
          ? "Motorcycle"
          : "vehicle";
    return `${subject} changed the hourly rate for ${vehicleLabel}${locationName ? ` at ${locationName}` : ""} from ${php(oldRate)} to ${php(newRate)}.`;
  }

  if (log.action === "slot.status_updated") {
    const status = asString(log.new_values.status)
      ?? asString(related.status);
    return `${subject} changed ${place || "a slot"} to ${status ?? "a new status"}.`;
  }

  if (log.action === "location.created") {
    return `${subject} added the location ${locationName ?? "a parking location"}.`;
  }

  if (log.action === "location.updated") {
    return `${subject} updated the location ${locationName ?? "a parking location"}.`;
  }

  if (log.action === "parking_settings.updated") {
    return `${subject} updated the parking settings.`;
  }

  const entity =
    log.entity_type === "location"
      ? "a location"
      : log.entity_type === "slot"
        ? "a slot"
        : log.entity_type === "payment"
          ? "a payment"
          : log.entity_type === "reservation"
            ? "a reservation"
            : "a PARKWISE record";
  return `${subject} updated ${entity}.`;
}

function relativeTime(createdAt: string, now: number | null): string {
  if (now === null) {
    return "";
  }

  const seconds = Math.max(
    0,
    Math.floor((now - new Date(createdAt).getTime()) / 1000),
  );
  if (seconds < 60) {
    return "Just now";
  }
  if (seconds < 3600) {
    const minutes = Math.floor(seconds / 60);
    return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  }
  if (seconds < 86400) {
    const hours = Math.floor(seconds / 3600);
    return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  }
  const days = Math.floor(seconds / 86400);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

function manilaDateKey(value: string): string {
  return manilaDateFormatter.format(new Date(value));
}

function ActionIcon({ type }: { type: ActionType }) {
  const paths: Record<ActionType, ReactNode> = {
    payment: <path d="M4 6h16v12H4zM4 10h16m-12 4h4" />,
    "check-in": <path d="M10 17l5-5-5-5M15 12H3m9-9h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" />,
    "check-out": <path d="M14 17l-5-5 5-5M9 12h12M15 3H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7" />,
    reservation: <><rect height="18" rx="2" width="16" x="4" y="3" /><path d="M8 8h8M8 12h8M8 16h5" /></>,
    account: <><circle cx="9" cy="8" r="3" /><path d="M3 21v-2a6 6 0 0 1 12 0v2" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M19 12a7 7 0 0 0-.1-1l2-1.5-2-3.4-2.4 1a7 7 0 0 0-1.7-1L14.5 3h-5l-.3 3a7 7 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.5a7 7 0 0 0 0 2l-2 1.5 2 3.4 2.4-1a7 7 0 0 0 1.7 1l.3 3h5l.3-3a7 7 0 0 0 1.7-1l2.4 1 2-3.4-2-1.5a7 7 0 0 0 .1-1Z" /></>,
  };

  return (
    <svg
      aria-hidden="true"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
    >
      {paths[type]}
    </svg>
  );
}

export function ActivityLogList({
  logs,
  actors,
  contextByEntityId,
}: ActivityLogListProps) {
  const [date, setDate] = useState("");
  const [type, setType] = useState("");
  const [person, setPerson] = useState("");
  const [search, setSearch] = useState("");
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setNow(Date.now()), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const actorById = useMemo(
    () => new Map(actors.map((actor) => [actor.user_id, actor])),
    [actors],
  );

  const people = useMemo(
    () =>
      [...new Set(
        logs
          .map((log) => {
            const actor = log.actor_id
              ? actorById.get(log.actor_id)
              : undefined;
            return log.actor_name
              ?? actor?.full_name
              ?? null;
          })
          .filter((name): name is string => name !== null),
      )].sort(),
    [actorById, logs],
  );

  const visibleLogs = useMemo(() => {
    const query = search.trim().toLowerCase();
    return logs.filter((log) => {
      const currentType = actionType(log);
      const sentence = sentenceForLog(
        log,
        actorById,
        contextByEntityId,
      );
      const actor = log.actor_id
        ? actorById.get(log.actor_id)
        : undefined;
      const actorName = log.actor_name ?? actor?.full_name ?? "";

      return (
        (date === "" || manilaDateKey(log.created_at) === date)
        && (type === "" || currentType === type)
        && (person === "" || actorName === person)
        && (
          query === ""
          || sentence.toLowerCase().includes(query)
          || actorName.toLowerCase().includes(query)
        )
      );
    });
  }, [actorById, contextByEntityId, date, logs, person, search, type]);

  return (
    <section className="mt-5 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <form
        className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2 xl:grid-cols-4"
        onSubmit={(event) => event.preventDefault()}
      >
        <label className="text-xs font-semibold text-slate-700">
          Date
          <input
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            onChange={(event) => setDate(event.target.value)}
            type="date"
            value={date}
          />
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Action type
          <select
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            onChange={(event) => setType(event.target.value)}
            value={type}
          >
            <option value="">All actions</option>
            {Object.entries(actionLabels).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Person
          <select
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            onChange={(event) => setPerson(event.target.value)}
            value={person}
          >
            <option value="">All people</option>
            {people.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Search
          <input
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search activity"
            type="search"
            value={search}
          />
        </label>
      </form>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {visibleLogs.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-600">
            No activity yet.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {visibleLogs.map((log) => {
              const type = actionType(log);
              const relative = relativeTime(log.created_at, now);
              return (
                <li className="p-4 sm:p-5" key={log.id}>
                  <div className="flex items-start gap-3">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${actionStyles[type]}`}
                    >
                      <ActionIcon type={type} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${actionStyles[type]}`}
                        >
                          {actionLabels[type]}
                        </span>
                        <time
                          className="text-xs text-slate-500"
                          dateTime={log.created_at}
                        >
                          {exactDateFormatter.format(new Date(log.created_at))}
                          {relative ? ` · ${relative}` : ""}
                        </time>
                      </div>
                      <p className="mt-2 text-sm leading-6 text-slate-900">
                        {sentenceForLog(
                          log,
                          actorById,
                          contextByEntityId,
                        )}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
