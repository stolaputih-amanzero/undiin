import ExcelJS from "exceljs";
import { parse as parseCsv } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import {
  getResultsExportFilename,
  serializeResultsCsv,
  serializeResultsXlsx,
} from "./results-export";

describe("event result export formatting", () => {
  const data = {
    event: {
      id: "event-id",
      title: '=SUM("formula")',
      status: "COMPLETED" as const,
      eventAt: null,
      location: "Gedung Serbaguna",
      completedAt: new Date("2026-11-05T00:00:00.000Z"),
    },
    summary: {
      totalPrizes: 1,
      completedPrizes: 1,
      totalWinners: 1,
      remainingSlots: 0,
      totalSlots: 1,
    },
    prizes: [
      {
        name: "Hadiah, Utama",
        category: "Utama",
        quantity: 1,
        slotCount: 1,
        status: "COMPLETED" as const,
        drawOrder: 1,
      },
    ],
    winners: [
      {
        prize: "Hadiah, Utama",
        slot: 1,
        couponNumber: "0007",
        participant: '\t=HYPERLINK("https://example.test")',
        photoUrl: null,
        strategy: "RANDOM" as const,
        selectedBlock: null,
        status: "FINALIZED" as const,
        finalizedAt: new Date("2026-11-05T00:00:00.000Z"),
        rejectionCode: null,
        rejectionReason: null,
      },
    ],
    rejectedDraws: [
      {
        prize: "Hadiah, Utama",
        slot: 1,
        couponNumber: "0008",
        participant: "Peserta ditolak",
        photoUrl: null,
        strategy: "RANDOM" as const,
        selectedBlock: "Blok A",
        status: "REJECTED" as const,
        finalizedAt: null,
        rejectionCode: "WINNER_ABSENT",
        rejectionReason: "Tidak hadir",
      },
    ],
    voidedWinners: [
      {
        prize: "Hadiah Hiburan",
        slot: 19,
        couponNumber: "0706",
        participant: "LINDA TAROREH",
        mode: "CANCEL_SLOT" as const,
        modeLabel: "Dibatalkan (tanpa undian ulang)",
        reason: "Hadiah hiburan 19 tidak tersedia",
        actorName: "Panitia",
        voidedAt: new Date("2026-12-07T14:30:00.000Z"),
      },
    ],
    draws: [],
  };

  it("quotes CSV values and neutralizes spreadsheet formulas", () => {
    const csv = serializeResultsCsv({
      ...data,
      draws: [
        ...data.winners,
        ...data.rejectedDraws,
        ...data.voidedWinners.map((item) => ({
          prize: item.prize,
          slot: item.slot,
          couponNumber: item.couponNumber,
          participant: item.participant,
          photoUrl: null,
          strategy: null,
          selectedBlock: null,
          status: "VOID" as const,
          finalizedAt: item.voidedAt,
          rejectionCode: "VOID_CANCEL_SLOT",
          rejectionReason: item.reason,
        })),
      ],
    });
    const records = parseCsv(csv, { bom: true });

    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"Hadiah, Utama"');
    expect(records[1][5]).toBe(`'\t=HYPERLINK("https://example.test")`);
    expect(records[1][4]).toBe("0007");
    expect(csv).toContain('"REJECTED"');
    expect(csv).toContain('"VOID"');
    expect(csv).toContain('"Hadiah hiburan 19 tidak tersedia"');
    expect(csv).toContain('"Blok A"');
  });

  it("creates the five canonical result workbook sheets", async () => {
    const buffer = await serializeResultsXlsx(data);
    const parsed = new ExcelJS.Workbook();
    await parsed.xlsx.load(Uint8Array.from(buffer).buffer);

    expect(parsed.worksheets.map((sheet) => sheet.name)).toEqual([
      "Ringkasan",
      "Pemenang",
      "Hadiah",
      "Draw Ditolak",
      "Pembatalan Pemenang",
    ]);
    expect(parsed.getWorksheet("Pemenang")?.getCell("C2").value).toBe("0007");
    expect(parsed.getWorksheet("Pemenang")?.getCell("A1").value).toBe("Hadiah");
    expect(parsed.getWorksheet("Pemenang")?.getCell("D2").value).toBe(
      data.winners[0].participant,
    );
    expect(parsed.getWorksheet("Pemenang")?.getCell("D2").type).toBe(
      ExcelJS.ValueType.String,
    );
    expect(parsed.getWorksheet("Draw Ditolak")?.rowCount).toBe(2);
    expect(parsed.getWorksheet("Draw Ditolak")?.getCell("G2").value).toBe(
      "WINNER_ABSENT",
    );
    expect(parsed.getWorksheet("Pembatalan Pemenang")?.rowCount).toBe(2);
    expect(
      parsed.getWorksheet("Pembatalan Pemenang")?.getCell("F2").value,
    ).toBe("Hadiah hiburan 19 tidak tersedia");
  });

  it("produces a stable, safe filename", () => {
    expect(getResultsExportFilename("HUT GPIB & 75 Tahun", "xlsx")).toBe(
      "hasil-undian-HUT-GPIB-75-Tahun.xlsx",
    );
    expect(getResultsExportFilename("", "csv")).toBe("hasil-undian-acara.csv");
  });
});
