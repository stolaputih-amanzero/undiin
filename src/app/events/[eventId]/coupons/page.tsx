import Link from "next/link";
import { and, asc, count, desc, eq, ilike, or, inArray, sql } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { EventSubnav } from "@/components/event-subnav";
import { AutoBlockPanel } from "@/features/coupons/auto-block-panel";
import { BulkCouponStatusPanel } from "@/features/coupons/bulk-status-panel";
import { CouponImportPanel } from "@/features/coupons/coupon-import-panel";
import { CouponRowActions } from "@/features/coupons/coupon-row-actions";
import { CouponStatusControl } from "@/features/coupons/coupon-status-control";
import { ManualCouponPanel } from "@/features/coupons/manual-coupon-panel";
import { ResetCouponsModal } from "@/features/coupons/reset-coupons-modal";
import { getHybridCategories } from "@/features/events/draw-strategy";
import { requirePageRole } from "@/lib/auth/require-role";
import {
  couponImports,
  coupons,
  eventConfigs,
  events,
  prizes,
} from "@/db/schema";
import { db } from "@/lib/db";

type Props = {
  params: Promise<{ eventId: string }>;
  searchParams: Promise<{ q?: string; page?: string }>;
};

const pageSize = 50;

const importStatusLabels = {
  PENDING: "Menunggu",
  VALIDATING: "Memvalidasi",
  VALID: "Siap diimport",
  INVALID: "Ada baris invalid",
  IMPORTED: "Selesai",
  FAILED: "Gagal",
  CANCELLED: "Dibatalkan",
} as const;

export default async function EventCouponsPage({
  params,
  searchParams,
}: Props) {
  const actor = await requirePageRole([
    "ADMIN",
    "SUPER_ADMIN",
    "OPERATOR",
    "AUDITOR",
    "VIEWER",
  ]);
  const [{ eventId }, query] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) {
    notFound();
  }

  const search = (query.q ?? "").trim().slice(0, 100);
  const parsedPage = Number.parseInt(query.page ?? "1", 10);
  const currentPage =
    Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
  const escapedSearch = search.replace(/[%_\\]/g, "\\$&");
  const filter = and(
    eq(coupons.eventId, eventId),
    search
      ? or(
          ilike(coupons.couponNumber, `%${escapedSearch}%`),
          ilike(coupons.holderName, `%${escapedSearch}%`),
        )
      : undefined,
  );

  const [
    eventRows,
    configRows,
    prizeRows,
    countRows,
    statusStatsRows,
    blockStatsRows,
    firstCouponRow,
    lastCouponRow,
    couponRows,
    imports,
    pendingImports,
  ] = await Promise.all([
    db.select().from(events).where(eq(events.id, eventId)).limit(1),
    db
      .select({
        drawStrategy: eventConfigs.drawStrategy,
        blockStrategy: eventConfigs.blockStrategy,
      })
      .from(eventConfigs)
      .where(eq(eventConfigs.eventId, eventId))
      .limit(1),
    db
      .select({ category: prizes.category, quantity: prizes.quantity })
      .from(prizes)
      .where(eq(prizes.eventId, eventId)),
    db.select({ total: count() }).from(coupons).where(filter),
    db
      .select({
        status: coupons.status,
        total: count(),
      })
      .from(coupons)
      .where(eq(coupons.eventId, eventId))
      .groupBy(coupons.status),
    db
      .select({
        distinctBlocks: sql<number>`count(distinct nullif(btrim(${coupons.blockKey}), ''))`,
        missingBlocks: sql<number>`count(*) filter (where ${coupons.blockKey} is null or btrim(${coupons.blockKey}) = '')`,
      })
      .from(coupons)
      .where(and(eq(coupons.eventId, eventId), eq(coupons.status, "ACTIVE"))),
    db
      .select({ couponNumber: coupons.couponNumber })
      .from(coupons)
      .where(eq(coupons.eventId, eventId))
      .orderBy(asc(coupons.normalizedNumber))
      .limit(1),
    db
      .select({ couponNumber: coupons.couponNumber })
      .from(coupons)
      .where(eq(coupons.eventId, eventId))
      .orderBy(desc(coupons.normalizedNumber))
      .limit(1),
    db
      .select({
        id: coupons.id,
        couponNumber: coupons.couponNumber,
        holderName: coupons.holderName,
        blockKey: coupons.blockKey,
        status: coupons.status,
        createdAt: coupons.createdAt,
      })
      .from(coupons)
      .where(filter)
      .orderBy(asc(coupons.normalizedNumber))
      .limit(pageSize)
      .offset((currentPage - 1) * pageSize),
    db
      .select({
        id: couponImports.id,
        filename: couponImports.filename,
        status: couponImports.status,
        totalRows: couponImports.totalRows,
        validRows: couponImports.validRows,
        invalidRows: couponImports.invalidRows,
        createdAt: couponImports.createdAt,
      })
      .from(couponImports)
      .where(eq(couponImports.eventId, eventId))
      .orderBy(desc(couponImports.createdAt))
      .limit(10),
    db
      .select({
        id: couponImports.id,
        filename: couponImports.filename,
        status: couponImports.status,
        totalRows: couponImports.totalRows,
        validRows: couponImports.validRows,
        invalidRows: couponImports.invalidRows,
      })
      .from(couponImports)
      .where(
        and(
          eq(couponImports.eventId, eventId),
          inArray(couponImports.status, ["VALID", "INVALID"]),
        ),
      )
      .orderBy(desc(couponImports.createdAt))
      .limit(5),
  ]);
  const [event] = eventRows;
  if (!event) {
    notFound();
  }

  const config = configRows[0];
  const drawStrategy = config?.drawStrategy ?? "RANDOM";
  const hybridCategories = getHybridCategories(config?.blockStrategy);
  const hybridCategorySet = new Set(hybridCategories);
  const hybridPrizeSlots = prizeRows.reduce((sum, prize) => {
    const normalized = (prize.category ?? "").trim().toLocaleUpperCase("en-US");
    return hybridCategorySet.has(normalized) ? sum + prize.quantity : sum;
  }, 0);

  const activeCount = Number(
    statusStatsRows.find((r) => r.status === "ACTIVE")?.total ?? 0,
  );
  const inactiveCount = Number(
    statusStatsRows.find((r) => r.status === "INACTIVE")?.total ?? 0,
  );
  const allCouponsTotal = statusStatsRows.reduce(
    (sum, r) => sum + Number(r.total ?? 0),
    0,
  );
  const currentBlockCount = Number(blockStatsRows[0]?.distinctBlocks ?? 0);
  const missingBlockCount = Number(blockStatsRows[0]?.missingBlocks ?? 0);
  const firstCoupon = firstCouponRow[0]?.couponNumber ?? null;
  const lastCoupon = lastCouponRow[0]?.couponNumber ?? null;

  const isAdmin = actor.role === "ADMIN" || actor.role === "SUPER_ADMIN";
  const canEdit =
    isAdmin && (event.status === "DRAFT" || event.status === "READY");
  const total = countRows[0]?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const queryString = search ? `&q=${encodeURIComponent(search)}` : "";
  if (currentPage > totalPages) {
    redirect(
      `/events/${eventId}/coupons?page=${totalPages}${
        search ? `&q=${encodeURIComponent(search)}` : ""
      }`,
    );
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
          <p className="eyebrow">DATA ACARA</p>
          <h1>Kupon — {event.title}</h1>
          <p className="page-description">
            Nomor kupon disimpan sebagai teks agar angka nol di depan tetap
            terjaga. Acara terkunci hanya dapat dilihat.
          </p>
        </div>
      </div>

      <EventSubnav
        active="coupons"
        eventId={event.id}
        presentationToken={event.presentationToken}
        status={event.status}
      />

      <section className="poka-summary-bar" aria-label="Ringkasan Pool Kupon">
        <div className="poka-summary-stat">
          <span>TOTAL TERDAFTAR</span>
          <strong>{allCouponsTotal.toLocaleString("id-ID")}</strong>
        </div>
        <div className="poka-summary-stat stat-active">
          <span>AKTIF (TERJUAL)</span>
          <strong>{activeCount.toLocaleString("id-ID")}</strong>
        </div>
        <div className="poka-summary-stat stat-inactive">
          <span>NONAKTIF (TIDAK TERJUAL)</span>
          <strong>{inactiveCount.toLocaleString("id-ID")}</strong>
        </div>
        <div className="poka-summary-stat">
          <span>BLOK AKTIF / SLOT HYBRID</span>
          <strong>
            {currentBlockCount} / {hybridPrizeSlots}
          </strong>
        </div>
      </section>

      <section className="panel coupon-import-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">KUPON TIDAK TERJUAL</p>
            <h2>Nonaktifkan atau aktifkan kupon per rentang</h2>
          </div>
          <span className="readiness-score">
            {inactiveCount.toLocaleString("id-ID")} nonaktif
          </span>
        </div>
        <BulkCouponStatusPanel
          activeCount={activeCount}
          canEdit={canEdit}
          eventId={eventId}
          firstCoupon={firstCoupon}
          inactiveCount={inactiveCount}
          lastCoupon={lastCoupon}
          totalCoupons={allCouponsTotal}
        />
      </section>

      <section className="panel coupon-import-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">PEMBAGIAN BLOK OTOMATIS</p>
            <h2>Bagi kupon aktif secara merata ke blok</h2>
          </div>
          <span className="readiness-score">{currentBlockCount} blok</span>
        </div>
        <AutoBlockPanel
          activeCount={activeCount}
          canEdit={canEdit}
          currentBlockCount={currentBlockCount}
          drawStrategy={drawStrategy}
          eventId={eventId}
          hybridCategories={hybridCategories}
          hybridPrizeSlots={hybridPrizeSlots}
          inactiveCount={inactiveCount}
          missingBlockCount={missingBlockCount}
        />
      </section>

      <section className="panel coupon-import-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">IMPORT KUPON</p>
            <h2>Upload dan validasi file</h2>
          </div>
          <span className="readiness-score">{total} kupon</span>
        </div>
        <CouponImportPanel
          canEdit={canEdit}
          eventId={eventId}
          recentImports={pendingImports}
        />
      </section>

      <section className="panel coupon-import-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">INPUT MANUAL</p>
            <h2>Buat kupon berdasarkan rentang atau daftar</h2>
          </div>
        </div>
        <ManualCouponPanel canEdit={canEdit} eventId={eventId} />
      </section>

      <section className="panel coupon-list-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">DAFTAR KUPON</p>
            <h2>Kupon terdaftar</h2>
          </div>
          <div className="coupon-panel-actions">
            {canEdit && total > 0 && (
              <ResetCouponsModal eventId={eventId} totalCoupons={total} />
            )}
            <span className="readiness-score">{total}</span>
          </div>
        </div>
        <form action={`/events/${eventId}/coupons`} className="table-search">
          <input
            aria-label="Cari kupon atau nama pemegang"
            defaultValue={search}
            maxLength={100}
            name="q"
            placeholder="Cari nomor kupon atau nama..."
          />
          <button type="submit">Cari</button>
        </form>
        {couponRows.length > 0 ? (
          <>
            <div className="coupon-table-wrap">
              <table className="events-table coupon-table">
                <thead>
                  <tr>
                    <th>NOMOR KUPON</th>
                    <th>NAMA PEMEGANG</th>
                    <th>BLOK</th>
                    <th>STATUS</th>
                    {canEdit && <th>AKSI</th>}
                  </tr>
                </thead>
                <tbody>
                  {couponRows.map((coupon) => (
                    <tr key={coupon.id}>
                      <td>
                        <strong>{coupon.couponNumber}</strong>
                      </td>
                      <td>{coupon.holderName || "—"}</td>
                      <td>{coupon.blockKey || "—"}</td>
                      <td>
                        <CouponStatusControl
                          canEdit={canEdit}
                          couponId={coupon.id}
                          eventId={eventId}
                          initialStatus={coupon.status}
                        />
                      </td>
                      {canEdit && (
                        <td>
                          <CouponRowActions
                            blockKey={coupon.blockKey}
                            canEdit={canEdit}
                            couponId={coupon.id}
                            couponNumber={coupon.couponNumber}
                            eventId={eventId}
                            holderName={coupon.holderName}
                          />
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-footer coupon-pagination">
              <span>
                Halaman {Math.min(currentPage, totalPages)} dari {totalPages} ·{" "}
                {total} kupon
              </span>
              <div>
                {currentPage > 1 && (
                  <Link
                    className="button button-quiet"
                    href={`/events/${eventId}/coupons?page=${currentPage - 1}${queryString}`}
                  >
                    <ChevronLeft size={15} /> Sebelumnya
                  </Link>
                )}
                {currentPage < totalPages && (
                  <Link
                    className="button button-quiet"
                    href={`/events/${eventId}/coupons?page=${currentPage + 1}${queryString}`}
                  >
                    Berikutnya <ChevronRight size={15} />
                  </Link>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="empty-state">
            <h3>{search ? "Kupon tidak ditemukan" : "Belum ada kupon"}</h3>
            <p>
              {search
                ? "Coba kata pencarian lain."
                : "Unggah file CSV atau XLSX untuk mulai mengisi daftar kupon."}
            </p>
          </div>
        )}
      </section>

      <section className="panel coupon-import-history">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">RIWAYAT</p>
            <h2>Riwayat import</h2>
          </div>
        </div>
        {imports.length === 0 ? (
          <p className="event-description">Belum ada riwayat import.</p>
        ) : (
          <div className="coupon-import-history-list">
            {imports.map((item) => (
              <div className="coupon-import-history-row" key={item.id}>
                <span>
                  <strong>{item.filename}</strong>
                  <small>
                    {item.createdAt.toLocaleString("id-ID", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                    {" · "}
                    {item.validRows} valid · {item.invalidRows} invalid
                  </small>
                </span>
                <span
                  className={`import-status import-status-${item.status.toLowerCase()}`}
                >
                  {importStatusLabels[item.status]}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
