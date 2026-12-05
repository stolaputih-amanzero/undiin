import Link from "next/link";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Gift,
  MapPin,
  Shuffle,
  Settings2,
  Ticket,
} from "lucide-react";
import { auth } from "@/auth";
import { AppShell } from "@/components/app-shell";
import { EventSubnav } from "@/components/event-subnav";
import { BlockSyncAlert } from "@/features/coupons/block-sync-alert";
import { getHybridCategories } from "@/features/events/draw-strategy";
import { LockEventForm } from "@/features/events/lock-event-form";
import { DuplicateEventButton } from "@/features/events/duplicate-event-button";
import { getEventReadiness } from "@/features/events/readiness";
import { canManageEvents } from "@/lib/auth/roles";
import {
  couponImports,
  coupons,
  eventConfigs,
  events,
  prizes,
  prizeSlots,
} from "@/db/schema";
import { db } from "@/lib/db";

type Props = {
  params: Promise<{ eventId: string }>;
};

export default async function EventOverviewPage({ params }: Props) {
  const { eventId } = await params;

  if (!/^[0-9a-f-]{36}$/i.test(eventId)) {
    notFound();
  }

  const [
    eventRows,
    configRows,
    couponRows,
    prizeRows,
    activeCouponRows,
    unresolvedImportRows,
    activePrizeRows,
    unassignedCouponRows,
    activeBlocks,
  ] = await Promise.all([
    db.select().from(events).where(eq(events.id, eventId)).limit(1),
    db
      .select()
      .from(eventConfigs)
      .where(eq(eventConfigs.eventId, eventId))
      .limit(1),
    db
      .select({ total: count() })
      .from(coupons)
      .where(eq(coupons.eventId, eventId)),
    db
      .select()
      .from(prizes)
      .where(eq(prizes.eventId, eventId))
      .orderBy(desc(prizes.drawOrder)),
    db
      .select({ total: count() })
      .from(coupons)
      .where(and(eq(coupons.eventId, eventId), eq(coupons.status, "ACTIVE"))),
    db
      .select({ total: count() })
      .from(couponImports)
      .where(
        and(
          eq(couponImports.eventId, eventId),
          inArray(couponImports.status, [
            "PENDING",
            "VALIDATING",
            "VALID",
            "INVALID",
          ]),
        ),
      ),
    db
      .select({
        drawOrder: prizes.drawOrder,
        category: prizes.category,
        tier: prizes.tier,
        quantity: prizes.quantity,
        slotCount: count(prizeSlots.id),
      })
      .from(prizes)
      .leftJoin(prizeSlots, eq(prizeSlots.prizeId, prizes.id))
      .where(and(eq(prizes.eventId, eventId), eq(prizes.status, "ACTIVE")))
      .groupBy(prizes.id),
    db
      .select({ total: count() })
      .from(coupons)
      .where(
        and(
          eq(coupons.eventId, eventId),
          eq(coupons.status, "ACTIVE"),
          sql`(${coupons.blockKey} is null or btrim(${coupons.blockKey}) = '')`,
        ),
      ),
    db
      .select({ blockKey: coupons.blockKey, total: count() })
      .from(coupons)
      .where(
        and(
          eq(coupons.eventId, eventId),
          eq(coupons.status, "ACTIVE"),
          sql`${coupons.blockKey} is not null and btrim(${coupons.blockKey}) <> ''`,
        ),
      )
      .groupBy(coupons.blockKey),
  ]);
  const [event] = eventRows;
  const [config] = configRows;

  if (!event) {
    notFound();
  }

  const session = await auth();
  const canManage = canManageEvents(session?.user?.role);
  const editable =
    canManage && (event.status === "DRAFT" || event.status === "READY");
  const hybridCategories = new Set(getHybridCategories(config?.blockStrategy));
  const hybridPrizeSlots = activePrizeRows.reduce(
    (sum, prize) =>
      hybridCategories.has((prize.category ?? "").trim().toUpperCase())
        ? sum + prize.quantity
        : sum,
    0,
  );
  const blockCounts = activeBlocks.map((b) => Number(b.total));
  const minBlockSize = blockCounts.length > 0 ? Math.min(...blockCounts) : 0;
  const maxBlockSize = blockCounts.length > 0 ? Math.max(...blockCounts) : 0;

  const readiness = getEventReadiness({
    title: event.title,
    couponCount: activeCouponRows[0]?.total ?? 0,
    unresolvedImportCount: unresolvedImportRows[0]?.total ?? 0,
    activePrizeOrders: activePrizeRows,
    unassignedCouponCount: unassignedCouponRows[0]?.total ?? 0,
    activeBlockCount: activeBlocks.length,
    allowRepeatWinner: config?.allowRepeatWinner,
    drawStrategy: config?.drawStrategy,
    blockStrategy: config?.blockStrategy,
  });
  const drawStrategyLabel =
    config?.drawStrategy === "HYBRID"
      ? "Hybrid · Pemerataan blok (khusus Hiburan)"
      : config?.drawStrategy === "RANDOM"
        ? "Random"
        : "Belum dikonfigurasi";
  const readinessStatusLabel =
    event.status === "LOCKED" || event.status === "RUNNING"
      ? "Terkunci"
      : editable
        ? readiness.isReady
          ? "Siap dikunci"
          : "Belum siap"
        : "Tidak dapat dikunci";
  const readinessStatusClass =
    readiness.isReady || event.status === "LOCKED" || event.status === "RUNNING"
      ? "ready"
      : "pending";
  const statusLabel =
    event.status === "RUNNING"
      ? "Berlangsung"
      : event.status === "READY"
        ? "Siap dimulai"
        : event.status === "LOCKED"
          ? "Dikunci"
          : event.status === "COMPLETED"
            ? "Selesai"
            : event.status === "ARCHIVED"
              ? "Diarsipkan"
              : "Draft";
  const eventDate = event.eventAt
    ? new Intl.DateTimeFormat("id-ID", {
        dateStyle: "full",
        timeStyle: "short",
        timeZone: "Asia/Jakarta",
      }).format(event.eventAt)
    : "Belum ditentukan";

  return (
    <AppShell>
      <div className="back-link-wrap">
        <Link className="back-link" href="/events">
          <ArrowLeft size={15} /> Semua acara
        </Link>
      </div>
      <div className="page-heading event-detail-heading">
        <div>
          <p className="eyebrow">RINGKASAN ACARA</p>
          <h1>{event.title}</h1>
          <p className="page-description">{event.description || "—"}</p>
        </div>
        <div className="event-heading-actions">
          <span className={`status-pill status-${event.status.toLowerCase()}`}>
            <span />
            {statusLabel}
          </span>
          {canManage && <DuplicateEventButton eventId={event.id} />}
          {editable && (
            <Link
              className="button button-quiet"
              href={`/events/${event.id}/settings`}
            >
              <Settings2 size={16} /> Pengaturan
            </Link>
          )}
        </div>
      </div>

      <EventSubnav
        active="overview"
        eventId={event.id}
        presentationToken={event.presentationToken}
        status={event.status}
      />

      <BlockSyncAlert
        activeCount={activeCouponRows[0]?.total ?? 0}
        canEdit={editable}
        currentBlockCount={activeBlocks.length}
        drawStrategy={config?.drawStrategy === "HYBRID" ? "HYBRID" : "RANDOM"}
        eventId={event.id}
        hybridPrizeSlots={hybridPrizeSlots}
        maxBlockSize={maxBlockSize}
        minBlockSize={minBlockSize}
        missingBlockCount={unassignedCouponRows[0]?.total ?? 0}
      />

      {editable ? (
        <section className="panel event-readiness-card">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">KESIAPAN ACARA</p>
              <h2>Checklist sebelum mengunci acara</h2>
            </div>
            <span className={`readiness-status ${readinessStatusClass}`}>
              {readinessStatusLabel}
            </span>
          </div>

          {!readiness.isReady && (
            <div className="readiness-pending-banner" role="status">
              <div>
                <strong>
                  {readiness.checks.filter((c) => !c.ready).length} syarat
                  belum terpenuhi:
                </strong>{" "}
                <span>
                  Klik item bertanda kuning di bawah untuk langsung menuju
                  halaman pengaturannya.
                </span>
              </div>
            </div>
          )}

          <ul className="readiness-checklist">
            {[
              ...readiness.checks.filter((c) => !c.ready),
              ...readiness.checks.filter((c) => c.ready),
            ].map((check) => {
              const href =
                check.target === "coupons-blocks"
                  ? `/events/${event.id}/coupons?tab=blocks`
                  : check.target === "coupons"
                    ? `/events/${event.id}/coupons`
                    : check.target === "prizes"
                      ? `/events/${event.id}/prizes`
                      : `/events/${event.id}/settings`;

              return (
                <li
                  className={check.ready ? "readiness-row-done" : "readiness-row-pending"}
                  key={check.label}
                >
                  <Link className="readiness-row-link" href={href}>
                    <span
                      aria-label={check.ready ? "Selesai" : "Belum"}
                      className={`readiness-check ${check.ready ? "complete" : ""}`}
                    >
                      {check.ready ? "✓" : "!"}
                    </span>
                    <span className="readiness-row-copy">
                      <strong>{check.label}</strong>
                      <small>{check.detail}</small>
                    </span>
                    <span
                      className={`readiness-row-action ${
                        check.ready ? "done" : "pending"
                      }`}
                    >
                      {check.actionLabel} →
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <LockEventForm canLock={readiness.isReady} eventId={event.id} />
        </section>
      ) : (
        <details className="panel event-readiness-collapsed">
          <summary className="event-readiness-summary">
            <span className="readiness-check complete">✓</span>
            <span>
              <strong>Seluruh syarat kesiapan acara telah terpenuhi &amp; dikunci</strong>
              <small>
                Konfigurasi kupon, hadiah, dan strategi undian terkunci untuk integritas pengundian. Klik untuk melihat rincian checklist.
              </small>
            </span>
            <span className={`readiness-status ${readinessStatusClass}`}>
              {readinessStatusLabel}
            </span>
          </summary>
          <ul className="readiness-checklist">
            {readiness.checks.map((check) => (
              <li key={check.label}>
                <span className="readiness-check complete">✓</span>
                <span>
                  <strong>{check.label}</strong>
                  <small>{check.detail}</small>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="event-detail-grid">
        <section className="panel event-summary-card">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">INFORMASI</p>
              <h2>Ringkasan acara</h2>
            </div>
            <span
              className="readiness-score"
              title="Versi konfigurasi acara saat ini"
            >
              Konfigurasi v{config?.configVersion ?? 1}
            </span>
          </div>
          <p className="event-description">
            {event.description || "Belum ada deskripsi acara."}
          </p>
          <div className="summary-facts">
            <div>
              <CalendarDays size={17} />
              <span>
                <small>Tanggal acara</small>
                <strong>{eventDate}</strong>
              </span>
            </div>
            {event.location && (
              <div>
                <MapPin size={17} />
                <span>
                  <small>Tempat pelaksanaan</small>
                  <strong>{event.location}</strong>
                </span>
              </div>
            )}
            <div>
              <Ticket size={17} />
              <span>
                <small>Jumlah kupon</small>
                <strong>{(couponRows[0]?.total ?? 0).toLocaleString("id-ID")} kupon</strong>
              </span>
            </div>
            <div>
              <Gift size={17} />
              <span>
                <small>Hadiah terkonfigurasi</small>
                <strong>{prizeRows.length} hadiah</strong>
              </span>
            </div>
            <div>
              <span className="event-policy-icon">↻</span>
              <span>
                <small>Kebijakan pemenang</small>
                <strong>
                  {config?.allowRepeatWinner
                    ? "Boleh menang ulang"
                    : "Tidak boleh menang ulang"}
                </strong>
              </span>
            </div>
            <div>
              <Shuffle size={17} />
              <span>
                <small>Strategi undian</small>
                <strong>{drawStrategyLabel}</strong>
              </span>
            </div>
          </div>
          <div className="summary-actions">
            <Link
              className="button button-quiet"
              href={`/events/${event.id}/prizes`}
            >
              Kelola hadiah <ArrowRight size={16} />
            </Link>
            <Link
              className="button button-quiet"
              href={`/events/${event.id}/coupons`}
            >
              Kelola kupon <ArrowRight size={16} />
            </Link>
            <Link
              className="button button-quiet"
              href={`/events/${event.id}/results`}
            >
              Hasil & penutupan <ArrowRight size={16} />
            </Link>
            {editable ? (
              <Link
                className="button button-primary"
                href={`/events/${event.id}/settings`}
              >
                Lengkapi pengaturan <ArrowRight size={16} />
              </Link>
            ) : (
              <span className="event-locked-note">
                Konfigurasi tidak dapat diubah pada status ini.
              </span>
            )}
          </div>
        </section>

        <section className="panel event-prizes-card">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">KONFIGURASI HADIAH</p>
              <h2>Hadiah acara</h2>
            </div>
            <span className="readiness-score">{prizeRows.length}</span>
          </div>
          {prizeRows.length > 0 ? (
            <div className="detail-prize-list">
              {prizeRows.map((prize) => (
                <div className="detail-prize-row" key={prize.id}>
                  <span className="detail-prize-icon">
                    <Gift size={16} />
                  </span>
                  <span>
                    <strong>{prize.name}</strong>
                    <small>
                      {prize.category || "Hadiah"} · Tier {prize.tier} · Urutan{" "}
                      {prize.drawOrder}
                    </small>
                  </span>
                  <b>×{prize.quantity} slot</b>
                </div>
              ))}
            </div>
          ) : (
            <p className="event-description">Hadiah belum ditambahkan.</p>
          )}
        </section>
      </div>
    </AppShell>
  );
}
