"use client";

import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Eye,
  Loader2,
  Search,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { useToast } from "@/components/ui/feedback";
import { CouponBlockError, filterCouponsByRange } from "./block-distribution";
import type {
  CouponListItem,
  CouponRangeGroup,
  CouponSortDir,
  CouponSortField,
  CouponStatusFilter,
} from "./coupon-ranges";
import { CouponRowActions } from "./coupon-row-actions";
import { CouponStatusControl } from "./coupon-status-control";

type Props = {
  eventId: string;
  canEdit: boolean;
  ranges: CouponRangeGroup[];
  totalRangesCount: number;
  totalMatchingCoupons: number;
  statusCounts: {
    all: number;
    active: number;
    inactive: number;
    disqualified: number;
  };
  currentPage: number;
  totalPages: number;
  statusFilter: CouponStatusFilter;
  search: string;
  sortBy: CouponSortField;
  sortDir: CouponSortDir;
};

const statusLabels: Record<CouponListItem["status"], string> = {
  ACTIVE: "Aktif",
  INACTIVE: "Nonaktif",
  DISQUALIFIED: "Didiskualifikasi",
};

const statusPillClass: Record<CouponListItem["status"], string> = {
  ACTIVE: "status-active",
  INACTIVE: "status-draft",
  DISQUALIFIED: "status-rejected",
};

const MODAL_PAGE_SIZE = 50;

export function CouponRangeTable({
  eventId,
  canEdit,
  ranges,
  totalRangesCount,
  totalMatchingCoupons,
  statusCounts,
  currentPage,
  totalPages,
  statusFilter,
  search,
  sortBy,
  sortDir,
}: Props) {
  const router = useRouter();
  const toast = useToast();
  const [selectedRange, setSelectedRange] = useState<CouponRangeGroup | null>(
    null,
  );
  const [modalPage, setModalPage] = useState(1);
  const [rangeEditOpen, setRangeEditOpen] = useState(false);
  const [subStart, setSubStart] = useState("");
  const [subEnd, setSubEnd] = useState("");
  const [editHolder, setEditHolder] = useState("");
  const [editBlock, setEditBlock] = useState("");
  const [editStatus, setEditStatus] =
    useState<CouponListItem["status"]>("ACTIVE");
  const [rangeBusy, setRangeBusy] = useState(false);
  const [rangeError, setRangeError] = useState<string | null>(null);

  function openRangeModal(range: CouponRangeGroup) {
    setSelectedRange(range);
    setModalPage(1);
    setRangeEditOpen(false);
    setSubStart(range.startNumber);
    setSubEnd(range.endNumber);
    setEditHolder(range.holderName ?? "");
    setEditBlock(range.blockKey ?? "");
    setEditStatus(range.status);
    setRangeError(null);
  }

  // Keep selectedRange synced with fresh props after router.refresh()
  const activeModalRange = selectedRange
    ? (ranges.find((r) => r.key === selectedRange.key) ?? selectedRange)
    : null;

  // Poka-Yoke live sub-range matching inside the currently opened range
  const subRangeCheck = useMemo(() => {
    if (!activeModalRange) {
      return { matched: [] as CouponListItem[], error: null as string | null };
    }
    const startVal = (subStart || activeModalRange.startNumber).trim();
    const endVal = (subEnd || activeModalRange.endNumber).trim();
    try {
      const matched = filterCouponsByRange(
        activeModalRange.items,
        startVal,
        endVal,
      );
      if (matched.length === 0) {
        return {
          matched: [] as CouponListItem[],
          error: `Nomor harus berada di dalam rentang ${activeModalRange.startNumber} – ${activeModalRange.endNumber}.`,
        };
      }
      return { matched, error: null as string | null };
    } catch (cause) {
      return {
        matched: [] as CouponListItem[],
        error:
          cause instanceof CouponBlockError
            ? cause.message
            : "Sub-rentang tidak valid.",
      };
    }
  }, [activeModalRange, subStart, subEnd]);

  async function saveRangeEdit(
    e: FormEvent<HTMLFormElement>,
    targetRange: CouponRangeGroup,
  ) {
    e.preventDefault();
    if (subRangeCheck.error || subRangeCheck.matched.length === 0) {
      setRangeError(subRangeCheck.error ?? "Pilih sub-rentang yang valid.");
      return;
    }
    setRangeBusy(true);
    setRangeError(null);
    try {
      const res = await fetch(`/api/events/${eventId}/coupons/bulk-edit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          couponIds: subRangeCheck.matched.map((item) => item.id),
          holderName: editHolder.trim() || null,
          blockKey: editBlock.trim() || null,
          status: editStatus,
        }),
      });
      const body = (await res.json()) as {
        error?: string;
        updatedCount?: number;
        autoSynced?: boolean;
        syncedBlockCount?: number;
        syncedActiveCount?: number;
      };
      if (!res.ok) {
        throw new Error(body.error ?? "Gagal memperbarui rentang kupon.");
      }
      const firstSub = subRangeCheck.matched[0]?.couponNumber ?? targetRange.startNumber;
      const lastSub =
        subRangeCheck.matched.at(-1)?.couponNumber ?? targetRange.endNumber;
      const syncMsg = body.autoSynced
        ? ` Blok otomatis disinkronkan (${(body.syncedActiveCount ?? 0).toLocaleString("id-ID")} kupon aktif → ${body.syncedBlockCount ?? 0} blok).`
        : "";
      toast.success(
        `${(body.updatedCount ?? subRangeCheck.matched.length).toLocaleString("id-ID")} kupon (${firstSub}–${lastSub}) diperbarui.${syncMsg}`,
      );
      setRangeEditOpen(false);
      setSelectedRange(null);
      router.refresh();
    } catch (cause) {
      setRangeError(
        cause instanceof Error
          ? cause.message
          : "Gagal memperbarui rentang kupon.",
      );
    } finally {
      setRangeBusy(false);
    }
  }

  function buildHref(overrides: {
    status?: CouponStatusFilter;
    q?: string;
    sort?: CouponSortField;
    dir?: CouponSortDir;
    page?: number;
  }) {
    const params = new URLSearchParams();
    const nextStatus = overrides.status ?? statusFilter;
    const nextQ = overrides.q !== undefined ? overrides.q : search;
    const nextSort = overrides.sort ?? sortBy;
    const nextDir = overrides.dir ?? sortDir;
    const nextPage = overrides.page ?? currentPage;

    if (nextStatus !== "ALL") params.set("status", nextStatus);
    if (nextQ) params.set("q", nextQ);
    if (nextSort !== "number") params.set("sort", nextSort);
    if (nextDir !== "asc") params.set("dir", nextDir);
    if (nextPage > 1) params.set("page", String(nextPage));

    const qs = params.toString();
    return qs ? `/events/${eventId}/coupons?${qs}` : `/events/${eventId}/coupons`;
  }

  function nextSortHref(field: CouponSortField) {
    const nextDir: CouponSortDir =
      sortBy === field && sortDir === "asc" ? "desc" : "asc";
    return buildHref({ sort: field, dir: nextDir, page: 1 });
  }

  function SortIcon({ field }: { field: CouponSortField }) {
    if (sortBy !== field) {
      return <ArrowUpDown className="sort-icon muted" size={13} />;
    }
    return sortDir === "asc" ? (
      <ArrowUp className="sort-icon active" size={13} />
    ) : (
      <ArrowDown className="sort-icon active" size={13} />
    );
  }

  const filterTabs: Array<{
    id: CouponStatusFilter;
    label: string;
    count: number;
  }> = [
    { id: "ALL", label: "Semua", count: statusCounts.all },
    { id: "ACTIVE", label: "Aktif", count: statusCounts.active },
    { id: "INACTIVE", label: "Nonaktif", count: statusCounts.inactive },
    ...(statusCounts.disqualified > 0
      ? [
          {
            id: "DISQUALIFIED" as const,
            label: "Didiskualifikasi",
            count: statusCounts.disqualified,
          },
        ]
      : []),
  ];

  const modalTotalPages = activeModalRange
    ? Math.max(1, Math.ceil(activeModalRange.items.length / MODAL_PAGE_SIZE))
    : 1;
  const clampedModalPage = Math.min(modalPage, modalTotalPages);
  const modalItems = activeModalRange
    ? activeModalRange.items.slice(
        (clampedModalPage - 1) * MODAL_PAGE_SIZE,
        clampedModalPage * MODAL_PAGE_SIZE,
      )
    : [];

  const searchLower = search.trim().toLocaleLowerCase("en-US");

  return (
    <>
      <div className="coupon-filter-toolbar">
        <div className="coupon-status-pills" role="navigation" aria-label="Filter status kupon">
          {filterTabs.map((tab) => (
            <Link
              className={`coupon-filter-pill ${statusFilter === tab.id ? "active" : ""}`}
              href={buildHref({ status: tab.id, page: 1 })}
              key={tab.id}
            >
              <span>{tab.label}</span>
              <strong>{tab.count.toLocaleString("id-ID")}</strong>
            </Link>
          ))}
        </div>

        <form action={`/events/${eventId}/coupons`} className="table-search">
          {statusFilter !== "ALL" && (
            <input name="status" type="hidden" value={statusFilter} />
          )}
          {sortBy !== "number" && (
            <input name="sort" type="hidden" value={sortBy} />
          )}
          {sortDir !== "asc" && (
            <input name="dir" type="hidden" value={sortDir} />
          )}
          <Search size={15} />
          <input
            aria-label="Cari nomor kupon, nama pemegang, atau blok"
            defaultValue={search}
            maxLength={100}
            name="q"
            placeholder="Cari nomor kupon, nama, atau blok..."
          />
          <button type="submit">Cari</button>
        </form>
      </div>

      {ranges.length > 0 ? (
        <>
          <div className="coupon-table-wrap">
            <table className="events-table coupon-table coupon-range-table">
              <thead>
                <tr>
                  <th>
                    <Link className="table-sort-link" href={nextSortHref("number")}>
                      <span>RENTANG NOMOR</span>
                      <SortIcon field="number" />
                    </Link>
                  </th>
                  <th>
                    <Link className="table-sort-link" href={nextSortHref("count")}>
                      <span>JUMLAH</span>
                      <SortIcon field="count" />
                    </Link>
                  </th>
                  <th>
                    <Link className="table-sort-link" href={nextSortHref("holder")}>
                      <span>NAMA PEMEGANG</span>
                      <SortIcon field="holder" />
                    </Link>
                  </th>
                  <th>
                    <Link className="table-sort-link" href={nextSortHref("block")}>
                      <span>BLOK</span>
                      <SortIcon field="block" />
                    </Link>
                  </th>
                  <th>
                    <Link className="table-sort-link" href={nextSortHref("status")}>
                      <span>STATUS</span>
                      <SortIcon field="status" />
                    </Link>
                  </th>
                  <th aria-label="Detail" />
                </tr>
              </thead>
              <tbody>
                {ranges.map((range) => {
                  const isSingle = range.startNumber === range.endNumber;
                  return (
                    <tr
                      className="coupon-range-row"
                      key={range.key}
                      onClick={() => openRangeModal(range)}
                    >
                      <td>
                        <strong className="coupon-range-num">
                          {isSingle
                            ? range.startNumber
                            : `${range.startNumber} – ${range.endNumber}`}
                        </strong>
                      </td>
                      <td>
                        <span className="coupon-count-chip">
                          {range.count.toLocaleString("id-ID")} kupon
                        </span>
                      </td>
                      <td>{range.holderName || "—"}</td>
                      <td>{range.blockKey || "—"}</td>
                      <td>
                        <span
                          className={`status-pill ${statusPillClass[range.status]}`}
                        >
                          <span />
                          {statusLabels[range.status]}
                        </span>
                      </td>
                      <td className="coupon-range-detail-cell">
                        <button
                          className="button button-quiet button-xs"
                          onClick={(e) => {
                            e.stopPropagation();
                            openRangeModal(range);
                          }}
                          type="button"
                        >
                          <Eye size={13} /> Detail
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="table-footer coupon-pagination">
            <span>
              Halaman {Math.min(currentPage, totalPages)} dari {totalPages} ·{" "}
              {totalRangesCount.toLocaleString("id-ID")} rentang (
              {totalMatchingCoupons.toLocaleString("id-ID")} kupon)
            </span>
            <div>
              {currentPage > 1 && (
                <Link
                  className="button button-quiet"
                  href={buildHref({ page: currentPage - 1 })}
                >
                  <ChevronLeft size={15} /> Sebelumnya
                </Link>
              )}
              {currentPage < totalPages && (
                <Link
                  className="button button-quiet"
                  href={buildHref({ page: currentPage + 1 })}
                >
                  Berikutnya <ChevronRight size={15} />
                </Link>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="empty-state">
          <h3>
            {search || statusFilter !== "ALL"
              ? "Tidak ada kupon yang cocok"
              : "Belum ada kupon"}
          </h3>
          <p>
            {search || statusFilter !== "ALL"
              ? "Coba ubah filter status atau kata kunci pencarian."
              : "Unggah file CSV/XLSX atau buat kupon manual pada panel di atas."}
          </p>
        </div>
      )}

      {/* DETAIL RENTANG & CRUD KUPON SATUAN MODAL */}
      {activeModalRange && (
        <div
          aria-label="Detail rentang kupon"
          aria-modal="true"
          className="modal-backdrop"
          onClick={() => setSelectedRange(null)}
          role="dialog"
        >
          <div
            className="modal-card coupon-range-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <p className="eyebrow">DETAIL RENTANG KUPON</p>
                <h3>
                  {activeModalRange.startNumber === activeModalRange.endNumber
                    ? `Kupon #${activeModalRange.startNumber}`
                    : `${activeModalRange.startNumber} – ${activeModalRange.endNumber}`}
                </h3>
                <p className="coupon-modal-subtitle">
                  {activeModalRange.count.toLocaleString("id-ID")} kupon ·{" "}
                  {activeModalRange.holderName || "Tanpa nama pemegang"} ·{" "}
                  {activeModalRange.blockKey
                    ? `Blok ${activeModalRange.blockKey}`
                    : "Tanpa blok"}{" "}
                  · <strong>{statusLabels[activeModalRange.status]}</strong>
                </p>
              </div>
              <button
                aria-label="Tutup detail"
                className="modal-close"
                onClick={() => setSelectedRange(null)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body">
              {canEdit && (
                <div className="coupon-range-edit-panel">
                  <div className="coupon-range-edit-top">
                    <span>
                      Perlu mengubah nama pemilik, blok, atau status untuk{" "}
                      <strong>
                        semua {activeModalRange.count.toLocaleString("id-ID")}{" "}
                        kupon
                      </strong>{" "}
                      di rentang ini sekaligus?
                    </span>
                    <button
                      className="button button-quiet button-xs"
                      onClick={() => {
                        if (!rangeEditOpen) {
                          setSubStart(activeModalRange.startNumber);
                          setSubEnd(activeModalRange.endNumber);
                          setEditHolder(activeModalRange.holderName ?? "");
                          setEditBlock(activeModalRange.blockKey ?? "");
                          setEditStatus(activeModalRange.status);
                          setRangeError(null);
                        }
                        setRangeEditOpen((prev) => !prev);
                      }}
                      type="button"
                    >
                      <Edit3 size={13} />{" "}
                      {rangeEditOpen ? "Tutup Edit Rentang" : "Edit Rentang Ini"}
                    </button>
                  </div>

                  {rangeEditOpen && (
                    <form
                      className="coupon-range-edit-form"
                      onSubmit={(e) => void saveRangeEdit(e, activeModalRange)}
                    >
                      <div className="coupon-range-edit-grid">
                        {activeModalRange.items.length <= 500 ? (
                          <>
                            <label className="form-field">
                              <span>Dari Nomor (Sub-rentang)</span>
                              <select
                                onChange={(e) => {
                                  const nextStart = e.target.value;
                                  setSubStart(nextStart);
                                  setRangeError(null);
                                  // Poka-Yoke: if end < new start, clamp end up to new start automatically
                                  const startIdx = activeModalRange.items.findIndex(
                                    (it) => it.couponNumber === nextStart,
                                  );
                                  const endIdx = activeModalRange.items.findIndex(
                                    (it) => it.couponNumber === subEnd,
                                  );
                                  if (startIdx >= 0 && endIdx < startIdx) {
                                    setSubEnd(nextStart);
                                  }
                                }}
                                value={subStart}
                              >
                                {activeModalRange.items.map((item) => (
                                  <option key={item.id} value={item.couponNumber}>
                                    {item.couponNumber}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="form-field">
                              <span>Sampai Nomor (Sub-rentang)</span>
                              <select
                                onChange={(e) => {
                                  setSubEnd(e.target.value);
                                  setRangeError(null);
                                }}
                                value={subEnd}
                              >
                                {(() => {
                                  const startIdx = Math.max(
                                    0,
                                    activeModalRange.items.findIndex(
                                      (it) => it.couponNumber === subStart,
                                    ),
                                  );
                                  return activeModalRange.items
                                    .slice(startIdx)
                                    .map((item) => (
                                      <option
                                        key={item.id}
                                        value={item.couponNumber}
                                      >
                                        {item.couponNumber}
                                      </option>
                                    ));
                                })()}
                              </select>
                            </label>
                          </>
                        ) : (
                          <>
                            <label className="form-field">
                              <span>Dari Nomor (Sub-rentang)</span>
                              <input
                                maxLength={128}
                                onChange={(e) => {
                                  setSubStart(e.target.value);
                                  setRangeError(null);
                                }}
                                placeholder={activeModalRange.startNumber}
                                required
                                type="text"
                                value={subStart}
                              />
                            </label>
                            <label className="form-field">
                              <span>Sampai Nomor (Sub-rentang)</span>
                              <input
                                maxLength={128}
                                onChange={(e) => {
                                  setSubEnd(e.target.value);
                                  setRangeError(null);
                                }}
                                placeholder={activeModalRange.endNumber}
                                required
                                type="text"
                                value={subEnd}
                              />
                            </label>
                          </>
                        )}
                        <label className="form-field">
                          <span>Nama Pemegang (kosongkan jika tidak ada)</span>
                          <input
                            maxLength={200}
                            onChange={(e) => setEditHolder(e.target.value)}
                            placeholder="Nama pembeli / pemegang"
                            type="text"
                            value={editHolder}
                          />
                        </label>
                        <label className="form-field">
                          <span>Blok (opsional)</span>
                          <input
                            disabled={editStatus === "INACTIVE"}
                            maxLength={100}
                            onChange={(e) => setEditBlock(e.target.value)}
                            placeholder={
                              editStatus === "INACTIVE"
                                ? "Otomatis kosong saat Nonaktif"
                                : "Contoh: B01"
                            }
                            type="text"
                            value={editStatus === "INACTIVE" ? "" : editBlock}
                          />
                        </label>
                        <label className="form-field">
                          <span>Status</span>
                          <select
                            onChange={(e) =>
                              setEditStatus(
                                e.target.value as CouponListItem["status"],
                              )
                            }
                            value={editStatus}
                          >
                            <option value="ACTIVE">Aktif</option>
                            <option value="INACTIVE">
                              Nonaktif (Tidak Terjual)
                            </option>
                            <option value="DISQUALIFIED">Didiskualifikasi</option>
                          </select>
                        </label>
                      </div>
                      {(subRangeCheck.error || rangeError) && (
                        <p className="form-error" role="alert">
                          {subRangeCheck.error ?? rangeError}
                        </p>
                      )}
                      <div className="coupon-range-edit-actions">
                        <small>
                          Terpilih{" "}
                          <strong>
                            {subRangeCheck.matched.length.toLocaleString("id-ID")}{" "}
                            dari{" "}
                            {activeModalRange.count.toLocaleString("id-ID")}{" "}
                            kupon
                          </strong>{" "}
                          {subRangeCheck.matched.length > 0 &&
                          subRangeCheck.matched.length < activeModalRange.count
                            ? "(rentang akan otomatis dipecah setelah disimpan)"
                            : ""}
                        </small>
                        <button
                          className="button button-primary button-xs"
                          disabled={
                            rangeBusy ||
                            Boolean(subRangeCheck.error) ||
                            subRangeCheck.matched.length === 0
                          }
                          type="submit"
                        >
                          {rangeBusy ? (
                            <>
                              <Loader2 className="spin" size={13} /> Menyimpan...
                            </>
                          ) : (
                            "Simpan Perubahan Rentang"
                          )}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              <div className="coupon-modal-table-wrap">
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
                  {modalItems.map((coupon) => {
                    const isHighlighted =
                      searchLower.length > 0 &&
                      coupon.couponNumber
                        .toLocaleLowerCase("en-US")
                        .includes(searchLower);
                    return (
                      <tr
                        className={
                          isHighlighted ? "coupon-row-highlighted" : undefined
                        }
                        key={coupon.id}
                      >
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
                    );
                  })}
                </tbody>
              </table>
            </div>

            {modalTotalPages > 1 && (
              <div className="table-footer coupon-pagination">
                <span>
                  Halaman {clampedModalPage} dari {modalTotalPages} (
                  {activeModalRange.items.length.toLocaleString("id-ID")} kupon)
                </span>
                <div>
                  {clampedModalPage > 1 && (
                    <button
                      className="button button-quiet button-xs"
                      onClick={() => setModalPage((p) => Math.max(1, p - 1))}
                      type="button"
                    >
                      <ChevronLeft size={14} /> Sebelumnya
                    </button>
                  )}
                  {clampedModalPage < modalTotalPages && (
                    <button
                      className="button button-quiet button-xs"
                      onClick={() =>
                        setModalPage((p) => Math.min(modalTotalPages, p + 1))
                      }
                      type="button"
                    >
                      Berikutnya <ChevronRight size={14} />
                    </button>
                  )}
                </div>
              </div>
            )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

