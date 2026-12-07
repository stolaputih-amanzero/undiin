import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

export type AuditExportRow = {
  id: string;
  createdAt: Date;
  action: string;
  entityType: string;
  entityId: string | null;
  actorName: string | null;
  actorRole: string | null;
  reason: string | null;
  beforeJson: Record<string, unknown> | null;
  afterJson: Record<string, unknown> | null;
};

export type AuditExportEvent = {
  id: string;
  title: string;
  status?: string;
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  EVENT_CREATED: "Acara Dibuat",
  EVENT_UPDATED: "Informasi Acara Diperbarui",
  EVENT_LOCKED: "Acara Dikunci",
  EVENT_COMPLETED: "Acara Diselesaikan",
  EVENT_ARCHIVED: "Acara Diarsipkan",
  EVENT_DUPLICATED: "Acara Diduplikasi",
  EVENT_REOPENED_FOR_REDRAW: "Acara Dibuka Ulang untuk Undian Ulang",
  EVENT_THEME_UPDATED: "Tema Panggung Diperbarui",
  EVENT_LOGO_UPDATED: "Logo Acara Diunggah",
  EVENT_LOGO_REMOVED: "Logo Acara Dihapus",
  DRAW_STRATEGY_UPDATED: "Strategi Undian Diubah",
  ANIMATION_SETTINGS_UPDATED: "Pengaturan Animasi Diubah",
  PRESENTATION_TOKEN_ROTATED: "Token Proyektor Dirotasi",
  STAGE_SCENE_UPDATED: "Adegan Panggung Diubah",
  PRIZE_CREATED: "Hadiah Ditambahkan",
  PRIZE_UPDATED: "Hadiah Diperbarui",
  PRIZE_DELETED: "Hadiah Dihapus",
  PRIZE_SLOT_CANCELLED: "Slot Hadiah Ditutup",
  COUPONS_IMPORTED: "Kupon Diimpor",
  COUPONS_GENERATED: "Kupon Dibuat Massal",
  COUPONS_RESET: "Kupon Direset",
  DRAW_SESSION_OPENED: "Sesi Undian Dibuka",
  DRAW_SESSION_CLOSED: "Sesi Undian Ditutup",
  EVENT_DRAW_STARTED: "Pengundian Dimulai",
  DRAW_SELECTED: "Nomor Kupon Terpilih",
  DRAW_CONFIRMED: "Hasil Dikonfirmasi",
  DRAW_REJECTED: "Hasil Ditolak (Undi Ulang)",
  WINNER_FINALIZED: "Pemenang Disahkan",
  WINNER_VOIDED: "Pemenang Dibatalkan (Void)",
  WINNER_PHOTO_UPDATED: "Foto Pemenang Diunggah",
  WINNER_PHOTO_REMOVED: "Foto Pemenang Dihapus",
};

function formatDateTimeWib(date: Date): string {
  return `${new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "Asia/Jakarta",
  }).format(date)} WIB`;
}

function escapeCsvCell(value: unknown): string {
  let text = value == null ? "" : String(value);
  if (/^[\u0000-\u0020\uFEFF]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replaceAll('"', '""')}"`;
}

function formatJsonCompact(value: Record<string, unknown> | null): string {
  if (!value) return "";
  try {
    return JSON.stringify(value);
  } catch {
    return "";
  }
}

function formatAuditDetailSummary(row: AuditExportRow): string {
  const parts: string[] = [];
  const before = row.beforeJson ?? {};
  const after = row.afterJson ?? {};

  const couponNumber =
    typeof before.couponNumber === "string"
      ? before.couponNumber
      : typeof after.couponNumber === "string"
        ? after.couponNumber
        : null;
  const holderName =
    typeof before.holderName === "string"
      ? before.holderName
      : typeof after.holderName === "string"
        ? after.holderName
        : null;
  const prizeName =
    typeof before.prizeName === "string"
      ? before.prizeName
      : typeof after.prizeName === "string"
        ? after.prizeName
        : null;
  const slotNumber =
    typeof before.slotNumber === "number"
      ? before.slotNumber
      : typeof after.slotNumber === "number"
        ? after.slotNumber
        : null;

  if (prizeName) {
    parts.push(
      slotNumber !== null ? `${prizeName} (Slot ${slotNumber})` : prizeName,
    );
  }
  if (couponNumber) {
    parts.push(
      holderName ? `Kupon ${couponNumber} - ${holderName}` : `Kupon ${couponNumber}`,
    );
  }
  if (parts.length > 0) {
    return parts.join(" · ");
  }

  const fallback = formatJsonCompact(row.afterJson ?? row.beforeJson);
  return fallback.length > 140 ? `${fallback.slice(0, 137)}...` : fallback || "—";
}

export function getAuditExportFilename(
  eventTitle: string,
  format: "csv" | "xlsx" | "pdf",
): string {
  const slug =
    eventTitle
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "event";
  return `audit-trail-${slug}.${format}`;
}

export function serializeAuditCsv(rows: AuditExportRow[]): string {
  const headers = [
    "Audit ID",
    "Waktu (WIB)",
    "Aksi",
    "Keterangan Aksi",
    "Tipe Entitas",
    "ID Entitas",
    "Aktor",
    "Role Aktor",
    "Alasan / Catatan",
    "Before JSON",
    "After JSON",
  ];

  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) =>
      [
        row.id,
        formatDateTimeWib(row.createdAt),
        row.action,
        AUDIT_ACTION_LABELS[row.action] ?? row.action,
        row.entityType,
        row.entityId ?? "",
        row.actorName ?? "Sistem",
        row.actorRole ?? "",
        row.reason ?? "",
        formatJsonCompact(row.beforeJson),
        formatJsonCompact(row.afterJson),
      ]
        .map(escapeCsvCell)
        .join(","),
    ),
  ];

  return `\uFEFF${lines.join("\r\n")}`;
}

export async function serializeAuditXlsx(
  event: AuditExportEvent,
  rows: AuditExportRow[],
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Undiin";
  workbook.created = new Date();

  const summarySheet = workbook.addWorksheet("Ringkasan Audit");
  summarySheet.addRows([
    ["Laporan Jejak Audit Undian"],
    ["Nama Acara", event.title],
    ["Status Acara", event.status ?? "—"],
    ["Total Entri Audit", rows.length],
    ["Diekspor Pada", formatDateTimeWib(new Date())],
  ]);
  summarySheet.getColumn(1).width = 24;
  summarySheet.getColumn(2).width = 48;
  summarySheet.getRow(1).font = { bold: true, size: 15 };

  const logSheet = workbook.addWorksheet("Jejak Audit");
  logSheet.columns = [
    { header: "Waktu (WIB)", key: "createdAt", width: 26 },
    { header: "Keterangan Aksi", key: "actionLabel", width: 30 },
    { header: "Kode Aksi", key: "action", width: 26 },
    { header: "Tipe Entitas", key: "entityType", width: 16 },
    { header: "ID Entitas", key: "entityId", width: 38 },
    { header: "Aktor", key: "actor", width: 24 },
    { header: "Role Aktor", key: "actorRole", width: 16 },
    { header: "Alasan / Catatan", key: "reason", width: 42 },
    { header: "Ringkasan Data", key: "summary", width: 42 },
    { header: "Before JSON", key: "beforeJson", width: 40 },
    { header: "After JSON", key: "afterJson", width: 40 },
  ];

  logSheet.addRows(
    rows.map((row) => ({
      createdAt: formatDateTimeWib(row.createdAt),
      actionLabel: AUDIT_ACTION_LABELS[row.action] ?? row.action,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId ?? "",
      actor: row.actorName ?? "Sistem",
      actorRole: row.actorRole ?? "",
      reason: row.reason ?? "",
      summary: formatAuditDetailSummary(row),
      beforeJson: formatJsonCompact(row.beforeJson),
      afterJson: formatJsonCompact(row.afterJson),
    })),
  );

  logSheet.views = [{ state: "frozen", ySplit: 1 }];
  logSheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: logSheet.columnCount },
  };
  logSheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  logSheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF464FEB" },
  };

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export function serializeAuditPdf(
  event: AuditExportEvent,
  rows: AuditExportRow[],
): Buffer {
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "pt",
    format: "a4",
  });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("JEJAK AUDIT SISTEM — UNDIIN", 40, 38);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Acara: ${event.title}`, 40, 56);
  doc.text(
    `Diekspor: ${formatDateTimeWib(new Date())}  |  Total entri: ${rows.length}`,
    40,
    70,
  );

  autoTable(doc, {
    startY: 84,
    margin: { left: 40, right: 40, bottom: 38 },
    head: [
      [
        "No",
        "Waktu (WIB)",
        "Aksi",
        "Entitas",
        "Aktor",
        "Alasan / Catatan",
        "Ringkasan Data",
      ],
    ],
    body: rows.map((row, index) => [
      String(index + 1),
      formatDateTimeWib(row.createdAt),
      AUDIT_ACTION_LABELS[row.action] ?? row.action,
      row.entityType,
      row.actorName
        ? row.actorRole
          ? `${row.actorName} (${row.actorRole})`
          : row.actorName
        : "Sistem",
      row.reason || "—",
      formatAuditDetailSummary(row),
    ]),
    styles: {
      fontSize: 8,
      cellPadding: 4,
      overflow: "linebreak",
      valign: "top",
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [70, 79, 235],
      textColor: [255, 255, 255],
      fontStyle: "bold",
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 26 },
      1: { cellWidth: 108 },
      2: { cellWidth: 120 },
      3: { cellWidth: 64 },
      4: { cellWidth: 100 },
      5: { cellWidth: 165 },
      6: { cellWidth: "auto" },
    },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Halaman ${data.pageNumber} dari ${pageCount}`,
        doc.internal.pageSize.getWidth() - 40,
        doc.internal.pageSize.getHeight() - 20,
        { align: "right" },
      );
    },
  });

  return Buffer.from(doc.output("arraybuffer"));
}

