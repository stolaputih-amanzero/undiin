import ExcelJS from "exceljs";

const CSV_COLUMNS = [
  ["event_name", "Nama Acara"],
  ["event_status", "Status Acara"],
  ["prize", "Hadiah"],
  ["slot", "Slot"],
  ["coupon_number", "Nomor Kupon"],
  ["participant", "Nama Peserta"],
  ["strategy", "Strategi"],
  ["selected_block", "Blok Terpilih"],
  ["status", "Status Hasil"],
  ["finalized_at", "Waktu Finalisasi"],
  ["rejection_code", "Kode Penolakan"],
  ["rejection_reason", "Alasan Penolakan"],
] as const;

function readSelectedBlock(snapshot: Record<string, unknown>): string | null {
  return typeof snapshot.selectedBlock === "string"
    ? snapshot.selectedBlock
    : null;
}

function escapeCsvValue(value: unknown): string {
  let text = value == null ? "" : String(value);
  if (/^[\u0000-\u0020\uFEFF]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replaceAll('"', '""')}"`;
}

export async function getCanonicalEventResults(eventId: string) {
  const { getEventResults } = await import("./results-data");
  const results = await getEventResults(eventId);
  if (!results) return null;

  const { event, winners, rejectedDraws, winnerCorrections, prizes, summary } =
    results;
  const finalizedRows = winners.map((winner) => ({
    prize: winner.prizeName,
    slot: winner.slotNumber,
    couponNumber: winner.couponNumber,
    participant: winner.holderName,
    photoUrl: winner.photoUrl,
    strategy: winner.strategy,
    selectedBlock: readSelectedBlock(winner.policySnapshot),
    status: "FINALIZED" as const,
    finalizedAt: winner.finalizedAt ?? winner.createdAt,
    rejectionCode: null,
    rejectionReason: null,
  }));
  const rejectedRows = rejectedDraws.map((draw) => ({
    prize: draw.prizeName,
    slot: draw.slotNumber,
    couponNumber: draw.couponNumber,
    participant: draw.holderName,
    photoUrl: null,
    strategy: draw.strategy,
    selectedBlock: readSelectedBlock(draw.policySnapshot),
    status: "REJECTED" as const,
    finalizedAt: null,
    rejectionCode: draw.rejectionCode,
    rejectionReason: draw.rejectionReason,
  }));
  const voidedWinners = winnerCorrections.map((correction) => {
    const before = correction.beforeJson ?? {};
    const after = correction.afterJson ?? {};
    const mode = after.mode === "CANCEL_SLOT" ? "CANCEL_SLOT" : "REDRAW";
    return {
      prize: typeof before.prizeName === "string" ? before.prizeName : "—",
      slot: typeof before.slotNumber === "number" ? before.slotNumber : null,
      couponNumber:
        typeof before.couponNumber === "string" ? before.couponNumber : "—",
      participant:
        typeof before.holderName === "string" ? before.holderName : null,
      mode: mode as "CANCEL_SLOT" | "REDRAW",
      modeLabel:
        mode === "CANCEL_SLOT"
          ? "Dibatalkan (tanpa undian ulang)"
          : "Dibatalkan (undi ulang)",
      reason: correction.reason ?? null,
      actorName: correction.actorName ?? null,
      voidedAt: correction.createdAt,
    };
  });
  const voidedDrawRows = voidedWinners.map((item) => ({
    prize: item.prize,
    slot: item.slot,
    couponNumber: item.couponNumber,
    participant: item.participant,
    photoUrl: null,
    strategy: null,
    selectedBlock: null,
    status: "VOID" as const,
    finalizedAt: item.voidedAt,
    rejectionCode:
      item.mode === "CANCEL_SLOT" ? "VOID_CANCEL_SLOT" : "VOID_REDRAW",
    rejectionReason: item.reason,
  }));

  const { presentationToken: _omittedToken, ...exportableEvent } = event;
  void _omittedToken;

  return {
    event: exportableEvent,
    summary,
    prizes: prizes.map((prize) => ({
      name: prize.name,
      category: prize.category,
      quantity: prize.quantity,
      slotCount: prize.slotCount,
      status: prize.status,
      drawOrder: prize.drawOrder,
    })),
    winners: finalizedRows,
    rejectedDraws: rejectedRows,
    voidedWinners,
    draws: [...finalizedRows, ...rejectedRows, ...voidedDrawRows],
  };
}

export type CanonicalEventResults = NonNullable<
  Awaited<ReturnType<typeof getCanonicalEventResults>>
>;

export function serializeResultsCsv(data: CanonicalEventResults) {
  const records = data.draws.map((draw) => [
    data.event.title,
    data.event.status,
    draw.prize,
    draw.slot,
    draw.couponNumber,
    draw.participant,
    draw.strategy,
    draw.selectedBlock,
    draw.status,
    draw.finalizedAt?.toISOString() ?? null,
    draw.rejectionCode,
    draw.rejectionReason,
  ]);
  return `\uFEFF${[
    CSV_COLUMNS.map(([, label]) => escapeCsvValue(label)).join(","),
    ...records.map((record) => record.map(escapeCsvValue).join(",")),
  ].join("\r\n")}\r\n`;
}

export async function serializeResultsXlsx(data: CanonicalEventResults) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Undiin";
  workbook.created = new Date();

  const summarySheet = workbook.addWorksheet("Ringkasan");
  summarySheet.addRows([
    ["Laporan Hasil Undian"],
    ["Nama Acara", data.event.title],
    ["Status Acara", data.event.status],
    ["Tanggal Acara", data.event.eventAt],
    ["Selesai Pada", data.event.completedAt],
    ["Total Hadiah", data.summary.totalPrizes],
    ["Total Slot", data.summary.totalSlots],
    ["Hadiah Selesai", data.summary.completedPrizes],
    ["Total Pemenang Final", data.summary.totalWinners],
    ["Total Pembatalan Pemenang", data.voidedWinners.length],
    ["Slot Tersisa", data.summary.remainingSlots],
  ]);
  summarySheet.getColumn(1).width = 28;
  summarySheet.getColumn(2).width = 42;
  summarySheet.getRow(1).font = { bold: true, size: 16 };
  for (const rowNumber of [4, 5]) {
    summarySheet.getCell(rowNumber, 2).numFmt = "dd mmmm yyyy hh:mm";
  }

  const winnerSheet = workbook.addWorksheet("Pemenang");
  winnerSheet.columns = [
    { header: "Hadiah", key: "prize", width: 28 },
    { header: "Slot", key: "slot", width: 10 },
    { header: "Nomor Kupon", key: "couponNumber", width: 20 },
    { header: "Nama Peserta", key: "participant", width: 28 },
    { header: "Strategi", key: "strategy", width: 14 },
    { header: "Blok Terpilih", key: "selectedBlock", width: 18 },
    { header: "Waktu Finalisasi", key: "finalizedAt", width: 24 },
  ];
  winnerSheet.addRows(data.winners);

  const prizeSheet = workbook.addWorksheet("Hadiah");
  prizeSheet.columns = [
    { header: "Hadiah", key: "name", width: 28 },
    { header: "Kategori", key: "category", width: 22 },
    { header: "Urutan", key: "drawOrder", width: 12 },
    { header: "Jumlah", key: "quantity", width: 12 },
    { header: "Total Slot", key: "slotCount", width: 14 },
    { header: "Status", key: "status", width: 16 },
  ];
  prizeSheet.addRows(data.prizes);

  const rejectedSheet = workbook.addWorksheet("Draw Ditolak");
  rejectedSheet.columns = [
    { header: "Hadiah", key: "prize", width: 28 },
    { header: "Slot", key: "slot", width: 10 },
    { header: "Nomor Kupon", key: "couponNumber", width: 20 },
    { header: "Nama Peserta", key: "participant", width: 28 },
    { header: "Strategi", key: "strategy", width: 14 },
    { header: "Blok Terpilih", key: "selectedBlock", width: 18 },
    { header: "Kode Penolakan", key: "rejectionCode", width: 22 },
    { header: "Alasan Penolakan", key: "rejectionReason", width: 36 },
  ];
  rejectedSheet.addRows(data.rejectedDraws);

  const voidedSheet = workbook.addWorksheet("Pembatalan Pemenang");
  voidedSheet.columns = [
    { header: "Hadiah", key: "prize", width: 28 },
    { header: "Slot", key: "slot", width: 10 },
    { header: "Nomor Kupon", key: "couponNumber", width: 20 },
    { header: "Nama Peserta", key: "participant", width: 28 },
    { header: "Mode Pembatalan", key: "modeLabel", width: 30 },
    { header: "Alasan Pembatalan", key: "reason", width: 42 },
    { header: "Dicatat Oleh", key: "actorName", width: 22 },
    { header: "Waktu Pembatalan", key: "voidedAt", width: 24 },
  ];
  voidedSheet.addRows(data.voidedWinners);

  for (const sheet of [winnerSheet, prizeSheet, rejectedSheet, voidedSheet]) {
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: sheet.columnCount },
    };
    sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF464FEB" },
    };
  }

  winnerSheet.getColumn("finalizedAt").numFmt = "dd mmmm yyyy hh:mm";
  voidedSheet.getColumn("voidedAt").numFmt = "dd mmmm yyyy hh:mm";

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export function getResultsExportFilename(
  eventTitle: string,
  format: "csv" | "xlsx",
) {
  const safeTitle =
    eventTitle
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 80) || "acara";
  return `hasil-undian-${safeTitle}.${format}`;
}
