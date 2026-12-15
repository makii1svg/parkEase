export type ReservationConfirmation = {
  id: string;
  code: string;
  reservedAt: string;
  locationName: string;
  slotCode: string;
  hourlyRatePhp: number;
};

export type ReservationActionState = {
  status: "idle" | "success" | "error";
  message: string;
  reservation?: ReservationConfirmation;
};

export const initialReservationActionState: ReservationActionState = {
  status: "idle",
  message: "",
};
