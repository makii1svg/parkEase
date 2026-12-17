export type AttendantLookupMode = "check-in" | "check-out" | "payments";

export type AttendantLookupRecord = {
  code: string;
  vehicleCode: string | null;
  reservationCode: string | null;
  reservationStatus:
    | "reserved"
    | "occupied"
    | "awaiting_payment"
    | "completed"
    | "cancelled"
    | "expired"
    | null;
  plate: string | null;
  vehicleType: "car" | "motorcycle" | null;
  customerName: string | null;
  slotCode: string | null;
  slotType: "regular" | "motorcycle" | "pwd" | null;
  locationName: string | null;
  reservedAt: string | null;
  startAt: string | null;
  endAt: string | null;
  entryAt: string | null;
  exitAt: string | null;
  hourlyRatePhp: number | null;
  feePhp: number | null;
  feeDuePhp: number | null;
  secondsParked: number | null;
  entryBlockedReason: string | null;
  availableVehicles: Array<{
    plate: string;
    vehicleType: "car" | "motorcycle";
  }>;
};

export type AttendantReservationVehicleLinkResult =
  | {
      status: "success";
      message: string;
      vehicle: {
        plate: string;
        vehicleType: "car" | "motorcycle";
      };
    }
  | { status: "error"; message: string };

export type AttendantLookupOutcome =
  | { kind: "found"; record: AttendantLookupRecord }
  | { kind: "matches"; records: AttendantLookupRecord[] }
  | { kind: "wrong-step"; message: string; href: string }
  | { kind: "not-found"; message: string }
  | { kind: "error"; message: string };
