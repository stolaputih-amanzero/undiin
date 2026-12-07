import { desc, eq } from "drizzle-orm";
import { auditLogs, events, users } from "@/db/schema";
import {
  getAuditExportFilename,
  serializeAuditCsv,
  serializeAuditPdf,
  serializeAuditXlsx,
} from "@/features/events/audit-export";
import { requireRole } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

type RouteContext = {
  params: Promise<{ eventId: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const xlsxContentType =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function GET(request: Request, { params }: RouteContext) {
  try {
    await requireRole([
      "SUPER_ADMIN",
      "ADMIN",
      "AUDITOR",
      "OPERATOR",
      "VIEWER",
    ]);
  } catch {
    return Response.json({ error: "Tidak memiliki akses." }, { status: 403 });
  }

  const { eventId } = await params;
  if (!uuidPattern.test(eventId)) {
    return Response.json({ error: "ID acara tidak valid." }, { status: 400 });
  }

  const formatParam = new URL(request.url).searchParams.get("format") ?? "csv";
  if (
    formatParam !== "csv" &&
    formatParam !== "xlsx" &&
    formatParam !== "pdf"
  ) {
    return Response.json(
      { error: "Format ekspor harus CSV, XLSX, atau PDF." },
      { status: 400 },
    );
  }

  const [eventRows, rows] = await Promise.all([
    db
      .select({ id: events.id, title: events.title, status: events.status })
      .from(events)
      .where(eq(events.id, eventId))
      .limit(1),
    db
      .select({
        id: auditLogs.id,
        createdAt: auditLogs.createdAt,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        actorName: users.name,
        actorRole: users.role,
        reason: auditLogs.reason,
        beforeJson: auditLogs.beforeJson,
        afterJson: auditLogs.afterJson,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorId, users.id))
      .where(eq(auditLogs.eventId, eventId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(5000),
  ]);

  const [event] = eventRows;
  if (!event) {
    return Response.json({ error: "Acara tidak ditemukan." }, { status: 404 });
  }

  const filename = getAuditExportFilename(event.title, formatParam);

  if (formatParam === "pdf") {
    const pdfBuffer = serializeAuditPdf(event, rows);
    return new Response(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (formatParam === "xlsx") {
    const xlsxBuffer = await serializeAuditXlsx(event, rows);
    return new Response(new Uint8Array(xlsxBuffer), {
      status: 200,
      headers: {
        "Content-Type": xlsxContentType,
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  return new Response(serializeAuditCsv(rows), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

