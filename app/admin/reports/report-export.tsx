"use client";

import { jsPDF } from "jspdf";
import type { ReportData } from "../../../lib/report-types";

type ExcelCell = string | number;

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function excelWorksheet(
  name: string,
  headers: string[],
  rows: ExcelCell[][],
): string {
  const headerRow = headers
    .map(
      (header) =>
        `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(header)}</Data></Cell>`,
    )
    .join("");
  const bodyRows = rows
    .map(
      (row) =>
        `<Row>${row
          .map((cell) => {
            const type = typeof cell === "number" ? "Number" : "String";
            return `<Cell><Data ss:Type="${type}">${escapeXml(String(cell))}</Data></Cell>`;
          })
          .join("")}</Row>`,
    )
    .join("");

  return `<Worksheet ss:Name="${escapeXml(name)}"><Table><Row>${headerRow}</Row>${bodyRows}</Table></Worksheet>`;
}

function excelXml(data: ReportData): string {
  const sheets = [
    excelWorksheet(
      "Daily Revenue",
      ["Date", "Revenue PHP", "Payment count"],
      data.dailyRevenue.map((row) => [
        row.date,
        row.revenuePhp,
        row.paymentCount,
      ]),
    ),
    excelWorksheet(
      "Monthly Revenue",
      ["Month", "Revenue PHP", "Payment count"],
      data.monthlyRevenue.map((row) => [
        row.month,
        row.revenuePhp,
        row.paymentCount,
      ]),
    ),
    excelWorksheet(
      "Occupancy",
      [
        "Location code",
        "Location",
        "Available",
        "Reserved",
        "Occupied",
        "Maintenance",
        "Total",
        "Occupancy %",
      ],
      data.occupancy.map((row) => [
        row.locationCode,
        row.locationName,
        row.available,
        row.reserved,
        row.occupied,
        row.maintenance,
        row.total,
        row.occupancyPercent ?? "",
      ]),
    ),
    excelWorksheet(
      "Peak Hours",
      ["Hour", "Entries"],
      data.peakHours.map((row) => [row.hour, row.entries]),
    ),
    excelWorksheet(
      "Vehicle Types",
      ["Vehicle type", "Reservations"],
      data.vehicleTypes.map((row) => [row.vehicleType, row.count]),
    ),
    excelWorksheet(
      "Slot Utilization",
      [
        "Location code",
        "Location",
        "Slots",
        "Reservations",
        "Utilization %",
      ],
      data.slotUtilization.map((row) => [
        row.locationCode,
        row.locationName,
        row.slotCount,
        row.reservationCount,
        row.utilizationPercent,
      ]),
    ),
    excelWorksheet(
      "Revenue by Location",
      ["Location code", "Location", "Revenue PHP", "Payment count"],
      data.revenueByLocation.map((row) => [
        row.locationCode,
        row.locationName,
        row.revenuePhp,
        row.paymentCount,
      ]),
    ),
  ];

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
<Styles><Style ss:ID="Header"><Font ss:Bold="1"/></Style></Styles>
${sheets.join("")}
</Workbook>`;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function downloadExcel(data: ReportData): void {
  downloadBlob(
    new Blob([excelXml(data)], {
      type: "application/vnd.ms-excel",
    }),
    `parkwise-report-${data.fromDate}-${data.toDate}.xls`,
  );
}

function downloadPdf(data: ReportData): void {
  const pdf = new jsPDF();
  let y = 24;

  const write = (text: string, size = 10): void => {
    if (y > 272) {
      pdf.addPage();
      y = 24;
    }
    pdf.setFontSize(size);
    pdf.text(text, 20, y);
    y += size > 12 ? 10 : 7;
  };

  pdf.setFont("helvetica", "bold");
  write("PARKWISE REPORT", 18);
  pdf.setFont("helvetica", "normal");
  write(data.periodLabel);
  write(`Revenue: PHP ${data.summary.revenuePhp.toFixed(2)}`);
  write(`Payments: ${data.summary.paymentCount}`);
  write(`Reservations: ${data.summary.reservationCount}`);
  write(`Entries: ${data.summary.entryCount}`);

  write("DAILY REVENUE", 12);
  data.dailyRevenue.forEach((row) =>
    write(`${row.date}: PHP ${row.revenuePhp.toFixed(2)} (${row.paymentCount})`),
  );

  write("REVENUE BY LOCATION", 12);
  data.revenueByLocation.forEach((row) =>
    write(
      `${row.locationCode} ${row.locationName}: PHP ${row.revenuePhp.toFixed(2)} (${row.paymentCount})`,
    ),
  );

  write("OCCUPANCY", 12);
  data.occupancy.forEach((row) =>
    write(
      `${row.locationCode}: ${row.occupied}/${row.total} occupied, ${row.available} available`,
    ),
  );

  write("PEAK HOURS", 12);
  data.peakHours.forEach((row) =>
    write(`${row.hour}: ${row.entries} entries`),
  );

  write("VEHICLE TYPES", 12);
  data.vehicleTypes.forEach((row) =>
    write(`${row.vehicleType}: ${row.count}`),
  );

  write("SLOT UTILIZATION", 12);
  data.slotUtilization.forEach((row) =>
    write(
      `${row.locationCode}: ${row.reservationCount}/${row.slotCount} reservations (${row.utilizationPercent}%)`,
    ),
  );

  pdf.save(`parkwise-report-${data.fromDate}-${data.toDate}.pdf`);
}

export function ReportExportButtons({ data }: { data: ReportData }) {
  return (
    <div className="flex flex-wrap gap-3">
      <button
        className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        onClick={() => downloadPdf(data)}
        type="button"
      >
        Download PDF
      </button>
      <button
        className="rounded-lg border border-blue-700 px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        onClick={() => downloadExcel(data)}
        type="button"
      >
        Download Excel
      </button>
    </div>
  );
}
