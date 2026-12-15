"use client";

import { jsPDF } from "jspdf";
import type { AttendantReceipt } from "../../lib/attendant-action-state";

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});

const phpFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
});

export function ReceiptDownloadButton({
  receipt,
}: {
  receipt: AttendantReceipt;
}) {
  function downloadReceipt(): void {
    const pdf = new jsPDF();
    const method =
      receipt.method === "manual_card"
        ? "Manual card terminal"
        : receipt.method === "cash"
          ? "Cash"
          : "Other";

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(18);
    pdf.text("PARKWISE PARKING RECEIPT", 20, 24);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(11);
    pdf.text(`Location: ${receipt.locationName}`, 20, 38);
    pdf.text(`Slot: ${receipt.slotCode}`, 20, 46);
    pdf.text(`Reservation: ${receipt.reservationCode}`, 20, 54);
    pdf.text(`Payment: ${receipt.paymentId ?? "Recorded"}`, 20, 62);
    pdf.text(`Method: ${method}`, 20, 70);
    if (receipt.reference) {
      pdf.text(`Reference: ${receipt.reference}`, 20, 78);
    }
    if (receipt.entryAt) {
      pdf.text(
        `Entry: ${dateFormatter.format(new Date(receipt.entryAt))}`,
        20,
        86,
      );
    }
    if (receipt.exitAt) {
      pdf.text(
        `Exit: ${dateFormatter.format(new Date(receipt.exitAt))}`,
        20,
        94,
      );
    }
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(14);
    pdf.text(
      `Amount paid: ${phpFormatter.format(receipt.amountPhp ?? 0)}`,
      20,
      108,
    );
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);
    pdf.text(
      `Issued: ${dateFormatter.format(new Date(receipt.occurredAt))}`,
      20,
      120,
    );
    pdf.save(`parkwise-${receipt.reservationCode}.pdf`);
  }

  return (
    <button
      className="mt-4 inline-flex min-h-11 items-center rounded-lg border border-teal-800 px-4 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800"
      onClick={downloadReceipt}
      type="button"
    >
      Download PDF receipt
    </button>
  );
}
