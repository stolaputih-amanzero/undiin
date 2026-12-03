import Link from "next/link";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import { ArrowDownToLine, ArrowLeft, FileSearch, ShieldCheck } from "lucide-react";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { EventSubnav } from "@/components/event-subnav";
import { auditLogs, events, users } from "@/db/schema";
import { requirePageRole } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

type Props = {
  params: Promise<{ eventId: string }>;
  searchParams: Promise<{ action?: string; q?: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const actionLabels: Record<string, string> = {
  EVENT_CREATED: "Acara Dibuat",
  EVENT_UPDATED: "Informasi Acara Diperbarui",
  EVENT_LOCKED: "Acara Dikunci",
  EVENT_COMPLETED: "Acara Diselesaikan",
  EVENT_ARCHIVED: "Acara Diarsipkan",
  EVENT_DUPLICATED: "Acara Diduplikasi",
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
  COUPONS_IMPORTED: "Kupon Diimpor",
  COUPONS_GENERATED: "Kupon Dibuat Massal",
  COUPONS_RESET: "Kupon Direset",
  DRAW_SESSION_OPENED: "Sesi Undian Dibuka",
  EVENT_DRAW_STARTED: "Pengundian Dimulai",
  DRAW_SELECTED: "Nomor Kupon Terpilih",
  DRAW_CONFIRMED: "Hasil Dikonfirmasi",
  DRAW_REJECTED: "Hasil Ditolak (Undi Ulang)",
  WINNER_FINALIZED: "Pemenang Disahkan",
  WINNER_VOIDED: "Pemenang Dibatalkan (Void)",
  WINNER_PHOTO_UPDATED: "Foto Pemenang Diunggah",
  WINNER_PHOTO_REMOVED: "Foto Pemenang Dihapus",
};

function formatDateTimeWib(date: Date) {
  return (
    new Intl.DateTimeFormat("id-ID", {
      dateStyle: "medium",
      timeStyle: "medium",
      timeZone: "Asia/Jakarta",
    }).format(date) + " WIB"
  );
}

export const dynamic = "force-dynamic";

export default async function EventAuditPage({ params, searchParams }: Props) {
  await requirePageRole([
    "SUPER_ADMIN",
    "ADMIN",
    "AUDITOR",
    "OPERATOR",
    "VIEWER",
  ]);
  const [{ eventId }, query] = await Promise.all([params, searchParams]);
  if (!uuidPattern.test(eventId)) {
    notFound();
  }

  const actionFilter = (query.action ?? "").trim();
  const searchText = (query.q ?? "").trim().slice(0, 100);
  const escaped = searchText.replace(/[%_\\]/g, "\\$&");

  const conditions = [eq(auditLogs.eventId, eventId)];
  if (actionFilter) {
    conditions.push(eq(auditLogs.action, actionFilter));
  }
  if (searchText) {
    conditions.push(
      or(
        ilike(auditLogs.action, `%${escaped}%`),
        ilike(auditLogs.entityType, `%${escaped}%`),
        ilike(auditLogs.reason, `%${escaped}%`),
        ilike(users.name, `%${escaped}%`),
      )!,
    );
  }

  const [eventRows, logRows, distinctActions] = await Promise.all([
    db
      .select({
        id: events.id,
        title: events.title,
        status: events.status,
        presentationToken: events.presentationToken,
      })
      .from(events)
      .where(eq(events.id, eventId))
      .limit(1),
    db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        reason: auditLogs.reason,
        beforeJson: auditLogs.beforeJson,
        afterJson: auditLogs.afterJson,
        createdAt: auditLogs.createdAt,
        actorName: users.name,
        actorRole: users.role,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorId, users.id))
      .where(and(...conditions))
      .orderBy(desc(auditLogs.createdAt))
      .limit(250),
    db
      .selectDistinct({ action: auditLogs.action })
      .from(auditLogs)
      .where(eq(auditLogs.eventId, eventId)),
  ]);

  const [event] = eventRows;
  if (!event) {
    notFound();
  }

  return (
    <AppShell>
      <div className="back-link-wrap">
        <Link className="back-link" href={`/events/${eventId}`}>
          <ArrowLeft size={15} /> Ringkasan acara
        </Link>
      </div>

      <div className="page-heading">
        <div>
          <p className="eyebrow">TRANSPARANSI &amp; KEPATUHAN</p>
          <h1>Jejak Audit — {event.title}</h1>
          <p className="page-description">
            Catatan kronologis permanen seluruh perubahan konfigurasi, undian,
            koreksi, dan pengesahan pemenang.
          </p>
        </div>
        <a
          className="button button-primary"
          href={`/api/events/${eventId}/audit`}
        >
          <ArrowDownToLine size={16} /> Ekspor Audit CSV
        </a>
      </div>

      <EventSubnav
        active="audit"
        eventId={event.id}
        presentationToken={event.presentationToken}
        status={event.status}
      />

      <section className="panel audit-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">RIWAYAT TERCATAT</p>
            <h2>Log aktivitas sistem</h2>
          </div>
          <span className="readiness-score">{logRows.length} entri</span>
        </div>

        <form action={`/events/${eventId}/audit`} className="audit-filter-bar">
          <input
            aria-label="Cari aktivitas atau aktor"
            defaultValue={searchText}
            maxLength={100}
            name="q"
            placeholder="Cari aksi, catatan, atau nama aktor..."
          />
          <select aria-label="Filter jenis aksi" defaultValue={actionFilter} name="action">
            <option value="">Semua jenis aksi</option>
            {distinctActions.map(({ action }) => (
              <option key={action} value={action}>
                {actionLabels[action] ?? action}
              </option>
            ))}
          </select>
          <button className="button button-quiet button-sm" type="submit">
            Terapkan Filter
          </button>
          {(actionFilter || searchText) && (
            <Link
              className="button button-quiet button-sm"
              href={`/events/${eventId}/audit`}
            >
              Reset
            </Link>
          )}
        </form>

        {logRows.length > 0 ? (
          <div className="events-table-wrap">
            <table className="events-table audit-table">
              <thead>
                <tr>
                  <th>WAKTU (WIB)</th>
                  <th>AKSI</th>
                  <th>AKTOR</th>
                  <th>ENTITAS / CATATAN</th>
                  <th>DETAIL PERUBAHAN</th>
                </tr>
              </thead>
              <tbody>
                {logRows.map((row) => (
                  <tr key={row.id}>
                    <td className="audit-time-col">
                      {formatDateTimeWib(row.createdAt)}
                    </td>
                    <td>
                      <span className="audit-action-pill">
                        <ShieldCheck size={13} />
                        {actionLabels[row.action] ?? row.action}
                      </span>
                      <small className="audit-action-code">{row.action}</small>
                    </td>
                    <td>
                      <strong>{row.actorName || "Sistem"}</strong>
                      {row.actorRole && (
                        <small className="audit-actor-role">
                          {row.actorRole}
                        </small>
                      )}
                    </td>
                    <td>
                      <span className="audit-entity-tag">{row.entityType}</span>
                      {row.reason && (
                        <p className="audit-reason-note">“{row.reason}”</p>
                      )}
                    </td>
                    <td>
                      {(row.beforeJson || row.afterJson) ? (
                        <details className="audit-json-details">
                          <summary>Lihat snapshot JSON</summary>
                          <pre>
                            {JSON.stringify(
                              {
                                before: row.beforeJson ?? undefined,
                                after: row.afterJson ?? undefined,
                              },
                              null,
                              2,
                            )}
                          </pre>
                        </details>
                      ) : (
                        <span className="audit-empty-diff">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="results-empty-state">
            <FileSearch size={24} />
            <p>Tidak ada entri audit yang cocok dengan filter saat ini.</p>
          </div>
        )}
      </section>
    </AppShell>
  );
}

