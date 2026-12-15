export type VehicleActionState = {
  status: "idle" | "success" | "error";
  message: string;
};

export const initialVehicleActionState: VehicleActionState = {
  status: "idle",
  message: "",
};
