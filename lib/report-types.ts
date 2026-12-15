export type ReportDailyRevenue = {
  date: string;
  revenuePhp: number;
  paymentCount: number;
};

export type ReportMonthlyRevenue = {
  month: string;
  revenuePhp: number;
  paymentCount: number;
};

export type ReportOccupancy = {
  locationCode: string;
  locationName: string;
  available: number;
  reserved: number;
  occupied: number;
  maintenance: number;
  total: number;
  occupancyPercent: number | null;
};

export type ReportPeakHour = {
  hour: string;
  entries: number;
};

export type ReportVehicleType = {
  vehicleType: "Car" | "Motorcycle" | "Legacy / unknown";
  count: number;
};

export type ReportSlotUtilization = {
  locationCode: string;
  locationName: string;
  slotCount: number;
  reservationCount: number;
  utilizationPercent: number;
};

export type ReportRevenueByLocation = {
  locationCode: string;
  locationName: string;
  revenuePhp: number;
  paymentCount: number;
};

export type ReportData = {
  periodLabel: string;
  fromDate: string;
  toDate: string;
  dailyRevenue: ReportDailyRevenue[];
  monthlyRevenue: ReportMonthlyRevenue[];
  occupancy: ReportOccupancy[];
  peakHours: ReportPeakHour[];
  vehicleTypes: ReportVehicleType[];
  slotUtilization: ReportSlotUtilization[];
  revenueByLocation: ReportRevenueByLocation[];
  summary: {
    revenuePhp: number;
    paymentCount: number;
    reservationCount: number;
    entryCount: number;
    occupiedCount: number;
    totalSlotCount: number;
  };
};
