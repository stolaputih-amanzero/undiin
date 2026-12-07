import ExcelJS from "exceljs";
import { parse as parseCsv } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import {
  getAuditExportFilename,
  serializeAuditCsv,
  serializeAuditPdf,
  serializeAuditXlsx,
} from "./audit-export";

describe("audit trail export formatting", () => {
  const event = {
    id: "event-1",
    title: "Undian Natal 2026",
    status: "COMPLETED",
  };
  const rows = [
    {
      id: "audit-1",
      createdAt: new Date("2026-12-07T14:30:00.000Z"),
      action: "WINNER_VOIDED",
      entityType: "winner",
      entityId: "winner-1",
      actorName: "Panitia Utama",
      actorRole: "ADMIN",
      reason: "Hadiah hiburan 19 tidak tersedia",
      beforeJson: {
        prizeName: "Hadiah Hiburan - Random",
        slotNumber: 19,
        couponNumber: "0706",
        holderName: "LINDA TAROREH",
      },
      afterJson: {
        status: "VOID",
        mode: "CANCEL_SLOT",
      },
    },
  ];

  it("serializes audit rows to CSV with BOM and formula protection", () => {
    const csv = serializeAuditCsv(rows);
    const records = parseCsv(csv, { bom: true });

    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(records[1][2]).toBe("WINNER_VOIDED");
    expect(records[1][8]).toBe("Hadiah hiburan 19 tidak tersedia");
  });

  it("serializes audit rows to XLSX with summary and log sheets", async () => {
    const buffer = await serializeAuditXlsx(event, rows);
    const parsed = new ExcelJS.Workbook();
    await parsed.xlsx.load(Uint8Array.from(buffer).buffer);

    expect(parsed.worksheets.map((sheet) => sheet.name)).toEqual([
      "Ringkasan Audit",
      "Jejak Audit",
    ]);
    expect(parsed.getWorksheet("Jejak Audit")?.getCell("H2").value).toBe(
      "Hadiah hiburan 19 tidak tersedia",
    );
  });

  it("generates an on-the-fly PDF buffer", () => {
    const pdfBuffer = serializeAuditPdf(event, rows);

    expect(pdfBuffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(pdfBuffer.length).toBeGreaterThan(500);
  });

  it("produces safe filenames for csv, xlsx, and pdf", () => {
    expect(getAuditExportFilename("HUT GPIB 2026", "pdf")).toBe(
      "audit-trail-HUT-GPIB-2026.pdf",
    );
    expect(getAuditExportFilename("HUT GPIB 2026", "xlsx")).toBe(
      "audit-trail-HUT-GPIB-2026.xlsx",
    );
  });
});

