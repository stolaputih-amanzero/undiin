import { desc, eq } from "drizzle-orm";
import { auditLogs, events, users } from "@/db/schema";
import { requireRole } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

type RouteContext = {
  params: Promise<{ eventId: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function escapeCsvCell(value: unknown): string {
  let text = value == null ? "" : String(value);
  if (/^[\u0000-\u0020\uFEFF]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replaceAll('"', '""')}"`;
}

export async function GET(_request: Request, { params }: RouteContext) {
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

  const [eventRows, rows] = await Promise.all([
    db
      .select({ id: events.id, title: events.title })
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

  const headers = [
    "Audit ID",
    "Waktu (WIB)",
    "Aksi",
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
        new Intl.DateTimeFormat("id-ID", {
          dateStyle: "medium",
          timeStyle: "medium",
          timeZone: "Asia/Jakarta",
        }).format(row.createdAt),
        row.action,
        row.entityType,
        row.entityId ?? "",
        row.actorName ?? "Sistem",
        row.actorRole ?? "",
        row.reason ?? "",
        row.beforeJson ? JSON.stringify(row.beforeJson) : "",
        row.afterJson ? JSON.stringify(row.afterJson) : "",
      ]
        .map(escapeCsvCell)
        .join(","),
    ),
  ];

  const slug = event.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

  return new Response(`\uFEFF${lines.join("\r\n")}`, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="audit-trail-${slug || "event"}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

