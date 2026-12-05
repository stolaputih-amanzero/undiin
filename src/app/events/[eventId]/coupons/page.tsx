import Link from "next/link";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { EventSubnav } from "@/components/event-subnav";
import {
  filterAndSortCouponRanges,
  groupCouponsIntoRanges,
  type CouponSortDir,
  type CouponSortField,
  type CouponStatusFilter,
} from "@/features/coupons/coupon-ranges";
import { BlockSyncAlert } from "@/features/coupons/block-sync-alert";
import { CouponRangeTable } from "@/features/coupons/coupon-range-table";
import { CouponToolsTabs } from "@/features/coupons/coupon-tools-tabs";
import { isAutoSyncBlocksEnabled } from "@/features/coupons/auto-block-sync";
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
  searchParams: Promise<{
    q?: string;
    page?: string;
    status?: string;
    sort?: string;
    dir?: string;
    tab?: string;
  }>;
};

const pageSize = 50;

function parseStatusFilter(raw?: string): CouponStatusFilter {
  if (raw === "ACTIVE" || raw === "INACTIVE" || raw === "DISQUALIFIED") {
    return raw;
  }
  return "ALL";
}

function parseSortField(raw?: string): CouponSortField {
  if (
    raw === "number" ||
    raw === "holder" ||
    raw === "count" ||
    raw === "block" ||
    raw === "status"
  ) {
    return raw;
  }
  return "number";
}

function parseSortDir(raw?: string): CouponSortDir {
  return raw === "desc" ? "desc" : "asc";
}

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
  const statusFilter = parseStatusFilter(query.status);
  const sortBy = parseSortField(query.sort);
  const sortDir = parseSortDir(query.dir);
  const parsedPage = Number.parseInt(query.page ?? "1", 10);
  const requestedPage =
    Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const [
    eventRows,
    configRows,
    prizeRows,
    statusStatsRows,
    blockStatsRows,
    allCouponRows,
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
      .select({
        id: coupons.id,
        couponNumber: coupons.couponNumber,
        normalizedNumber: coupons.normalizedNumber,
        holderName: coupons.holderName,
        blockKey: coupons.blockKey,
        status: coupons.status,
      })
      .from(coupons)
      .where(eq(coupons.eventId, eventId))
      .orderBy(asc(coupons.normalizedNumber)),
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
  const autoSyncBlocks = isAutoSyncBlocksEnabled(config?.blockStrategy);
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
  const disqualifiedCount = Number(
    statusStatsRows.find((r) => r.status === "DISQUALIFIED")?.total ?? 0,
  );
  const allCouponsTotal = statusStatsRows.reduce(
    (sum, r) => sum + Number(r.total ?? 0),
    0,
  );
  const currentBlockCount = Number(blockStatsRows[0]?.distinctBlocks ?? 0);
  const missingBlockCount = Number(blockStatsRows[0]?.missingBlocks ?? 0);

  // Compute min/max coupons per block for active coupons to detect imbalances
  const blockSizeCounts = new Map<string, number>();
  for (const row of allCouponRows) {
    if (row.status !== "ACTIVE") continue;
    const bk = row.blockKey?.trim();
    if (!bk) continue;
    blockSizeCounts.set(bk, (blockSizeCounts.get(bk) ?? 0) + 1);
  }
  const blockSizes = [...blockSizeCounts.values()];
  const minBlockSize = blockSizes.length > 0 ? Math.min(...blockSizes) : 0;
  const maxBlockSize = blockSizes.length > 0 ? Math.max(...blockSizes) : 0;

  const groupedRanges = groupCouponsIntoRanges(allCouponRows);
  const firstCoupon = groupedRanges[0]?.startNumber ?? null;
  const lastCoupon = groupedRanges.at(-1)?.endNumber ?? null;

  const filteredRanges = filterAndSortCouponRanges(groupedRanges, {
    statusFilter,
    search,
    sortBy,
    sortDir,
  });
  const totalRangesCount = filteredRanges.length;
  const totalMatchingCoupons = filteredRanges.reduce(
    (sum, r) => sum + r.count,
    0,
  );
  const totalPages = Math.max(1, Math.ceil(totalRangesCount / pageSize));
  const currentPage = Math.min(requestedPage, totalPages);
  const pageRanges = filteredRanges.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  const isAdmin = actor.role === "ADMIN" || actor.role === "SUPER_ADMIN";
  const canEdit =
    isAdmin && (event.status === "DRAFT" || event.status === "READY");

  const initialTab =
    query.tab === "manual" ||
    query.tab === "unsold" ||
    query.tab === "blocks" ||
    query.tab === "import"
      ? query.tab
      : "import";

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

      <BlockSyncAlert
        activeCount={activeCount}
        canEdit={canEdit}
        currentBlockCount={currentBlockCount}
        drawStrategy={drawStrategy}
        eventId={eventId}
        hybridPrizeSlots={hybridPrizeSlots}
        maxBlockSize={maxBlockSize}
        minBlockSize={minBlockSize}
        missingBlockCount={missingBlockCount}
      />

      <CouponToolsTabs
        activeCount={activeCount}
        allCouponsTotal={allCouponsTotal}
        autoSyncBlocks={autoSyncBlocks}
        canEdit={canEdit}
        currentBlockCount={currentBlockCount}
        drawStrategy={drawStrategy}
        eventId={eventId}
        firstCoupon={firstCoupon}
        hybridCategories={hybridCategories}
        hybridPrizeSlots={hybridPrizeSlots}
        inactiveCount={inactiveCount}
        initialTab={initialTab}
        lastCoupon={lastCoupon}
        missingBlockCount={missingBlockCount}
        recentImports={pendingImports}
      />

      <section className="panel coupon-list-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">DAFTAR KUPON</p>
            <h2>Kupon terdaftar (dikelompokkan per rentang)</h2>
          </div>
          <div className="coupon-panel-actions">
            {canEdit && allCouponsTotal > 0 && (
              <ResetCouponsModal
                eventId={eventId}
                totalCoupons={allCouponsTotal}
              />
            )}
            <span className="readiness-score">
              {totalRangesCount.toLocaleString("id-ID")} rentang ·{" "}
              {totalMatchingCoupons.toLocaleString("id-ID")} kupon
            </span>
          </div>
        </div>
        <CouponRangeTable
          canEdit={canEdit}
          currentPage={currentPage}
          eventId={eventId}
          ranges={pageRanges}
          search={search}
          sortBy={sortBy}
          sortDir={sortDir}
          statusCounts={{
            all: allCouponsTotal,
            active: activeCount,
            inactive: inactiveCount,
            disqualified: disqualifiedCount,
          }}
          statusFilter={statusFilter}
          totalMatchingCoupons={totalMatchingCoupons}
          totalPages={totalPages}
          totalRangesCount={totalRangesCount}
        />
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
