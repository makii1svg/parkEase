export type LocationActionState = {
  status: "idle" | "success" | "error";
  message: string;
};

export const initialLocationActionState: LocationActionState = {
  status: "idle",
  message: "",
};
