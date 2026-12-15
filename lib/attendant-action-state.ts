export type AttendantOperation = "entry" | "exit" | "payment";

export type AttendantReceipt = {
  operation: AttendantOperation;
  reservationCode: string;
  locationName: string;
  slotCode: string;
  occurredAt: string;
  amountPhp?: number;
  method?: string;
  entryAt?: string;
  exitAt?: string;
  paymentId?: string;
  reference?: string;
};

export type AttendantActionState = {
  status: "idle" | "success" | "error";
  message: string;
  receipt?: AttendantReceipt;
};

export const initialAttendantActionState: AttendantActionState = {
  status: "idle",
  message: "",
};
