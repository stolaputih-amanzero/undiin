import Link from "next/link";
import {
  Archive,
  ArrowRight,
  CalendarDays,
  Gift,
  Ticket,
  Trophy,
} from "lucide-react";
import { and, count, desc, eq, inArray } from "drizzle-orm";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AppShell } from "@/components/app-shell";
import { coupons, events, prizes, winners } from "@/db/schema";
import { db } from "@/lib/db";
import { isUserRole } from "@/lib/auth/roles";
import {
  buildEventStatusCounts,
  eventStatuses,
  type DashboardEventStatus,
} from "@/features/events/dashboard-data";

const statusLabels: Record<DashboardEventStatus, string> = {
  DRAFT: "Draft",
  READY: "Siap dimulai",
  LOCKED: "Dikunci",
  RUNNING: "Berlangsung",
  COMPLETED: "Selesai",
  ARCHIVED: "Diarsipkan",
};

function formatEventDate(date: Date | null) {
  if (!date) return "Tidak ditentukan";
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("id-ID").format(value);
}

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user?.id || !isUserRole(session.user.role)) {
    redirect("/login");
  }

  const [eventStatusRows, couponTotalRows, winnerStatusRows, recentEvents] =
    await Promise.all([
      db
        .select({ status: events.status, total: count() })
        .from(events)
        .groupBy(events.status),
      db.select({ total: count() }).from(coupons),
      db
        .select({ status: winners.status, total: count() })
        .from(winners)
        .groupBy(winners.status),
      db
        .select({
          id: events.id,
          title: events.title,
          status: events.status,
          eventAt: events.eventAt,
        })
        .from(events)
        .orderBy(desc(events.updatedAt), desc(events.createdAt))
        .limit(8),
    ]);

  const statusCounts = buildEventStatusCounts(eventStatusRows);
  const winnerCounts = Object.fromEntries(
    winnerStatusRows.map(({ status, total }) => [status, total]),
  );
  const activeWinners = winnerCounts.CONFIRMED ?? 0;
  const voidedWinners = winnerCounts.VOID ?? 0;
  const totalEvents = Object.values(statusCounts).reduce(
    (total, value) => total + value,
    0,
  );
  const recentEventIds = recentEvents.map((event) => event.id);
  const [recentCouponCounts, recentPrizeCounts, recentWinnerCounts] =
    recentEventIds.length > 0
      ? await Promise.all([
          db
            .select({ eventId: coupons.eventId, total: count() })
            .from(coupons)
            .where(inArray(coupons.eventId, recentEventIds))
            .groupBy(coupons.eventId),
          db
            .select({ eventId: prizes.eventId, total: count() })
            .from(prizes)
            .where(inArray(prizes.eventId, recentEventIds))
            .groupBy(prizes.eventId),
          db
            .select({ eventId: winners.eventId, total: count() })
            .from(winners)
            .where(
              and(
                inArray(winners.eventId, recentEventIds),
                eq(winners.status, "CONFIRMED"),
              ),
            )
            .groupBy(winners.eventId),
        ])
      : [[], [], []];
  const couponCountsByEvent = new Map(
    recentCouponCounts.map(({ eventId, total }) => [eventId, total]),
  );
  const prizeCountsByEvent = new Map(
    recentPrizeCounts.map(({ eventId, total }) => [eventId, total]),
  );
  const winnerCountsByEvent = new Map(
    recentWinnerCounts.map(({ eventId, total }) => [eventId, total]),
  );
  const totalEventsDenominator = Math.max(1, totalEvents);
  const totalCoupons = couponTotalRows[0]?.total ?? 0;
  const activeQuickEvent =
    recentEvents.find(
      (e) =>
        e.status === "RUNNING" || e.status === "LOCKED" || e.status === "READY",
    ) ?? recentEvents[0] ?? null;

  return (
    <AppShell>
      <div className="page-heading dashboard-heading">
        <div>
          <p className="eyebrow">RINGKASAN</p>
          <h1>Dashboard</h1>
          <p className="page-description">
            Pantau status acara, total kupon, pemenang sah, dan akses cepat ruang kendali.
          </p>
        </div>
        <Link className="button button-primary" href="/events">
          Lihat semua acara <ArrowRight size={16} />
        </Link>
      </div>

      {activeQuickEvent && (
        <section className="panel dashboard-quick-banner" aria-label="Akses cepat acara aktif">
          <div className="dashboard-quick-copy">
            <span className={`status-pill status-${activeQuickEvent.status.toLowerCase()}`}>
              <span />
              {statusLabels[activeQuickEvent.status]}
            </span>
            <strong>{activeQuickEvent.title}</strong>
            <small>Jadwal: {formatEventDate(activeQuickEvent.eventAt)}</small>
          </div>
          <div className="dashboard-quick-actions">
            <Link className="button button-quiet" href={`/events/${activeQuickEvent.id}`}>
              Kelola acara
            </Link>
            {(activeQuickEvent.status === "LOCKED" ||
              activeQuickEvent.status === "RUNNING") && (
              <Link
                className="button button-primary"
                href={`/operator/${activeQuickEvent.id}`}
              >
                Buka Pusat Komando <ArrowRight size={15} />
              </Link>
            )}
          </div>
        </section>
      )}

      <section
        aria-label="Ringkasan global"
        className="metric-grid dashboard-metrics"
      >
        <article className="metric-card">
          <div className="metric-top">
            <span className="metric-label">Total acara</span>
            <span className="metric-icon blue">
              <CalendarDays size={16} />
            </span>
          </div>
          <p className="metric-value">{formatNumber(totalEvents)}</p>
          <span className="metric-detail">Seluruh status acara</span>
        </article>
        <article className="metric-card">
          <div className="metric-top">
            <span className="metric-label">Total kupon</span>
            <span className="metric-icon violet">
              <Ticket size={16} />
            </span>
          </div>
          <p className="metric-value">{formatNumber(totalCoupons)}</p>
          <span className="metric-detail">Terdaftar di semua acara</span>
        </article>
        <article className="metric-card">
          <div className="metric-top">
            <span className="metric-label">Pemenang sah</span>
            <span className="metric-icon green">
              <Trophy size={16} />
            </span>
          </div>
          <p className="metric-value">{formatNumber(activeWinners)}</p>
          <span className="metric-detail">Tidak termasuk pemenang dibatalkan</span>
        </article>
        <article className="metric-card">
          <div className="metric-top">
            <span className="metric-label">Acara diarsipkan</span>
            <span className="metric-icon amber">
              <Archive size={16} />
            </span>
          </div>
          <p className="metric-value">{formatNumber(statusCounts.ARCHIVED)}</p>
          <span className="metric-detail">Catatan historis permanen</span>
        </article>
      </section>

      <div className="dashboard-insights-grid">
        <section
          aria-labelledby="event-status-heading"
          className="panel dashboard-panel"
        >
          <div className="panel-heading">
            <div>
              <p className="eyebrow">DISTRIBUSI STATUS</p>
              <h2 id="event-status-heading">Acara berdasarkan status</h2>
            </div>
            <CalendarDays size={18} />
          </div>
          <div className="dashboard-status-list">
            {eventStatuses.map((status) => (
              <div className="dashboard-status-row" key={status}>
                <span>{statusLabels[status]}</span>
                <div
                  aria-label={`${statusLabels[status]}: ${statusCounts[status]} acara`}
                  className="dashboard-status-track"
                  role="img"
                >
                  <span
                    className={`dashboard-status-bar dashboard-status-${status.toLowerCase()}`}
                    style={{
                      width: `${Math.round((statusCounts[status] / totalEventsDenominator) * 100)}%`,
                    }}
                  />
                </div>
                <strong>{formatNumber(statusCounts[status])}</strong>
              </div>
            ))}
          </div>
        </section>

        <section
          aria-labelledby="integrity-heading"
          className="panel dashboard-panel"
        >
          <div className="panel-heading">
            <div>
              <p className="eyebrow">INTEGRITAS HASIL</p>
              <h2 id="integrity-heading">Ringkasan audit &amp; penyelesaian</h2>
            </div>
            <Trophy size={18} />
          </div>
          <dl className="dashboard-integrity-list">
            <div>
              <dt>Acara berlangsung</dt>
              <dd>{formatNumber(statusCounts.RUNNING)}</dd>
            </div>
            <div>
              <dt>Acara siap / dikunci</dt>
              <dd>{formatNumber(statusCounts.READY + statusCounts.LOCKED)}</dd>
            </div>
            <div>
              <dt>Acara selesai</dt>
              <dd>{formatNumber(statusCounts.COMPLETED)}</dd>
            </div>
            <div>
              <dt>Pemenang dibatalkan (VOID)</dt>
              <dd>{formatNumber(voidedWinners)}</dd>
            </div>
          </dl>
          <p className="dashboard-readonly-note">
            Koreksi atau pembatalan pemenang dilakukan melalui halaman Hasil &amp; Jejak Audit masing-masing acara.
          </p>
        </section>
      </div>

      <section
        aria-labelledby="recent-events-heading"
        className="panel dashboard-recent-panel"
      >
        <div className="panel-heading">
          <div>
            <p className="eyebrow">AKTIVITAS TERBARU</p>
            <h2 id="recent-events-heading">Acara terbaru</h2>
          </div>
        </div>
        {recentEvents.length > 0 ? (
          <div className="events-table-wrap">
            <table className="events-table dashboard-recent-table">
              <thead>
                <tr>
                  <th>NAMA ACARA</th>
                  <th>STATUS</th>
                  <th>KUPON</th>
                  <th>HADIAH</th>
                  <th>PEMENANG SAH</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {recentEvents.map((event) => (
                  <tr key={event.id}>
                    <td>
                      <Link
                        className="event-title-link dashboard-event-link"
                        href={`/events/${event.id}`}
                      >
                        <span className="dashboard-event-icon">
                          <Gift size={16} />
                        </span>
                        <span>
                          <strong>{event.title}</strong>
                          <small>{formatEventDate(event.eventAt)}</small>
                        </span>
                      </Link>
                    </td>
                    <td>
                      <span
                        className={`status-pill status-${event.status.toLowerCase()}`}
                      >
                        <span />
                        {statusLabels[event.status]}
                      </span>
                    </td>
                    <td>
                      {formatNumber(couponCountsByEvent.get(event.id) ?? 0)}
                    </td>
                    <td>
                      {formatNumber(prizeCountsByEvent.get(event.id) ?? 0)}
                    </td>
                    <td>
                      {formatNumber(winnerCountsByEvent.get(event.id) ?? 0)}
                    </td>
                    <td>
                      <Link
                        aria-label={`Buka hasil ${event.title}`}
                        className="row-action"
                        href={`/events/${event.id}/results`}
                      >
                        <ArrowRight size={17} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="dashboard-empty-state">
            <CalendarDays size={24} />
            <p>Belum ada event. Buat event untuk memulai.</p>
          </div>
        )}
      </section>
    </AppShell>
  );
}
