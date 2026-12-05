"use client";

import { AlertTriangle, CheckCircle2, Eye, Loader2, ShieldAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { parseCouponParts } from "./block-distribution";

type Mode = "range" | "list";
type TargetStatus = "INACTIVE" | "ACTIVE";

type BulkStatusPreview = {
  matchedTotal: number;
  willChangeCount: number;
  alreadyInTargetCount: number;
  currentActiveCount: number;
  remainingActiveAfter: number;
  firstMatched: string | null;
  lastMatched: string | null;
  sample: Array<{
    couponNumber: string;
    currentStatus: string;
    blockKey: string | null;
  }>;
  notFoundCount: number;
  notFoundSample: string[];
  hadBlocksOnChanged: boolean;
};

type Props = {
  eventId: string;
  canEdit: boolean;
  totalCoupons: number;
  activeCount: number;
  inactiveCount: number;
  firstCoupon: string | null;
  lastCoupon: string | null;
};

export function BulkCouponStatusPanel({
  eventId,
  canEdit,
  totalCoupons,
  activeCount,
  inactiveCount,
  firstCoupon,
  lastCoupon,
}: Props) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("range");
  const [targetStatus, setTargetStatus] = useState<TargetStatus>("INACTIVE");
  const [startNumber, setStartNumber] = useState("");
  const [endNumber, setEndNumber] = useState("");
  const [listText, setListText] = useState("");
  const [preview, setPreview] = useState<BulkStatusPreview | null>(null);
  const [confirmZeroActive, setConfirmZeroActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function invalidate() {
    setPreview(null);
    setConfirmZeroActive(false);
    setError(null);
    setSuccess(null);
  }

  // Poka-Yoke live client-side validation before user can submit
  const inlineValidationError = useMemo(() => {
    if (mode === "range") {
      if (!startNumber.trim() || !endNumber.trim()) return null;
      const start = parseCouponParts(startNumber);
      const end = parseCouponParts(endNumber);
      if (!start || !end) {
        return "Nomor awal dan akhir harus mengandung angka (contoh: 4201 sampai 5000).";
      }
      if (start.prefix !== end.prefix || start.suffix !== end.suffix) {
        return `Prefix/suffix tidak sama ("${start.prefix}...${start.suffix}" vs "${end.prefix}...${end.suffix}").`;
      }
      if (start.numericValue > end.numericValue) {
        return `Nomor awal (${startNumber.trim()}) tidak boleh lebih besar dari nomor akhir (${endNumber.trim()}).`;
      }
      return null;
    }
    return null;
  }, [mode, startNumber, endNumber]);

  const canPreview =
    !busy &&
    !inlineValidationError &&
    (mode === "range"
      ? startNumber.trim().length > 0 && endNumber.trim().length > 0
      : listText.trim().length > 0);

  async function submit(dryRun: boolean) {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const payload =
        mode === "range"
          ? {
              mode: "range" as const,
              startNumber: startNumber.trim(),
              endNumber: endNumber.trim(),
              targetStatus,
              dryRun,
            }
          : {
              mode: "list" as const,
              text: listText,
              targetStatus,
              dryRun,
            };

      const res = await fetch(`/api/events/${eventId}/coupons/bulk-status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        error?: string;
        preview?: BulkStatusPreview;
        updatedCount?: number;
        autoSynced?: boolean;
        syncedBlockCount?: number;
        syncedActiveCount?: number;
      };
      if (data.preview) {
        setPreview(data.preview);
        setConfirmZeroActive(false);
      }
      if (!res.ok) {
        throw new Error(data.error ?? "Gagal memproses perubahan status kupon.");
      }
      if (!dryRun) {
        const count = data.updatedCount ?? 0;
        const blockHint = data.autoSynced
          ? ` Blok otomatis disinkronkan (${(data.syncedActiveCount ?? 0).toLocaleString("id-ID")} kupon aktif → ${data.syncedBlockCount ?? 0} blok).`
          : data.preview?.hadBlocksOnChanged
            ? " Klik 'Sinkronkan Blok Sekarang' agar pembagian blok tetap seimbang."
            : "";
        setPreview(null);
        setStartNumber("");
        setEndNumber("");
        setListText("");
        setSuccess(
          `${count.toLocaleString("id-ID")} kupon berhasil diubah menjadi ${targetStatus === "INACTIVE" ? "NONAKTIF (Tidak Terjual)" : "AKTIF"}.${blockHint}`,
        );
        router.refresh();
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Gagal memproses perubahan status kupon.",
      );
    } finally {
      setBusy(false);
    }
  }

  function handlePreviewSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canPreview) return;
    void submit(true);
  }

  if (!canEdit) {
    return (
      <p className="event-locked-note">
        Status kupon tidak terjual hanya dapat diatur sebelum acara dikunci.
      </p>
    );
  }

  if (totalCoupons === 0) {
    return (
      <p className="event-description">
        Belum ada kupon terdaftar. Import atau buat kupon terlebih dahulu sebelum menandai kupon tidak terjual.
      </p>
    );
  }

  const isZeroActiveRisk =
    preview !== null &&
    targetStatus === "INACTIVE" &&
    preview.remainingActiveAfter === 0 &&
    preview.willChangeCount > 0;

  return (
    <form className="poka-panel-form" onSubmit={handlePreviewSubmit}>
      <div className="poka-helper-strip">
        <span>
          Kupon aktif saat ini: <strong>{activeCount.toLocaleString("id-ID")}</strong> ·
          Tidak terjual (nonaktif): <strong>{inactiveCount.toLocaleString("id-ID")}</strong>
        </span>
        {firstCoupon && lastCoupon && (
          <span>
            Rentang terdaftar: <code>{firstCoupon}</code> s/d <code>{lastCoupon}</code>
          </span>
        )}
      </div>

      <div className="poka-controls-row">
        <div className="segmented" role="tablist" aria-label="Aksi status kupon">
          <button
            aria-selected={targetStatus === "INACTIVE"}
            className={targetStatus === "INACTIVE" ? "active" : ""}
            onClick={() => {
              setTargetStatus("INACTIVE");
              invalidate();
            }}
            role="tab"
            type="button"
          >
            Tandai Tidak Terjual (Nonaktif)
          </button>
          <button
            aria-selected={targetStatus === "ACTIVE"}
            className={targetStatus === "ACTIVE" ? "active" : ""}
            onClick={() => {
              setTargetStatus("ACTIVE");
              invalidate();
            }}
            role="tab"
            type="button"
          >
            Aktifkan Kembali
          </button>
        </div>

        <div className="segmented" role="tablist" aria-label="Metode pilih kupon">
          <button
            aria-selected={mode === "range"}
            className={mode === "range" ? "active" : ""}
            onClick={() => {
              setMode("range");
              invalidate();
            }}
            role="tab"
            type="button"
          >
            Rentang Nomor
          </button>
          <button
            aria-selected={mode === "list"}
            className={mode === "list" ? "active" : ""}
            onClick={() => {
              setMode("list");
              invalidate();
            }}
            role="tab"
            type="button"
          >
            Daftar Nomor
          </button>
        </div>
      </div>

      {mode === "range" ? (
        <div className="manual-coupon-grid">
          <label className="form-field">
            Dari nomor kupon
            <input
              maxLength={128}
              onChange={(e) => {
                setStartNumber(e.target.value);
                invalidate();
              }}
              placeholder={firstCoupon ? `Contoh: ${firstCoupon}` : "Contoh: 4201"}
              required
              type="text"
              value={startNumber}
            />
          </label>
          <label className="form-field">
            Sampai nomor kupon
            <input
              maxLength={128}
              onChange={(e) => {
                setEndNumber(e.target.value);
                invalidate();
              }}
              placeholder={lastCoupon ? `Contoh: ${lastCoupon}` : "Contoh: 5000"}
              required
              type="text"
              value={endNumber}
            />
          </label>
        </div>
      ) : (
        <label className="form-field">
          Daftar nomor kupon (pisahkan dengan baris baru atau koma)
          <textarea
            onChange={(e) => {
              setListText(e.target.value);
              invalidate();
            }}
            placeholder={"0501\n0502\n0503"}
            rows={4}
            value={listText}
          />
        </label>
      )}

      {inlineValidationError && (
        <div className="poka-inline-warning" role="alert">
          <ShieldAlert size={16} />
          <span>{inlineValidationError}</span>
        </div>
      )}

      {error && (
        <div className="poka-inline-warning" role="alert">
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="poka-inline-success" role="status">
          <CheckCircle2 size={16} />
          <span>{success}</span>
        </div>
      )}

      <div className="poka-actions-row">
        <button
          className="button button-quiet"
          disabled={!canPreview}
          type="submit"
        >
          {busy ? (
            <>
              <Loader2 className="spin" size={14} /> Memeriksa...
            </>
          ) : (
            <>
              <Eye size={14} /> Pratinjau Dampak
            </>
          )}
        </button>

        {preview && preview.willChangeCount > 0 && (
          <button
            className="button button-primary"
            disabled={busy || (isZeroActiveRisk && !confirmZeroActive)}
            onClick={() => void submit(false)}
            type="button"
          >
            {busy
              ? "Menyimpan..."
              : targetStatus === "INACTIVE"
                ? `Nonaktifkan ${preview.willChangeCount.toLocaleString("id-ID")} Kupon`
                : `Aktifkan ${preview.willChangeCount.toLocaleString("id-ID")} Kupon`}
          </button>
        )}
      </div>

      {preview && (
        <div className="poka-preview-box">
          <div className="poka-preview-metrics">
            <div>
              <span>Cocok ditemukan</span>
              <strong>{preview.matchedTotal.toLocaleString("id-ID")}</strong>
            </div>
            <div>
              <span>Akan diubah</span>
              <strong>{preview.willChangeCount.toLocaleString("id-ID")}</strong>
            </div>
            <div>
              <span>Sudah berstatus sama</span>
              <strong>{preview.alreadyInTargetCount.toLocaleString("id-ID")}</strong>
            </div>
            <div>
              <span>Sisa kupon AKTIF setelah ini</span>
              <strong>{preview.remainingActiveAfter.toLocaleString("id-ID")}</strong>
            </div>
          </div>

          {preview.sample.length > 0 && (
            <p className="poka-preview-sample">
              Contoh nomor:{" "}
              {preview.sample.map((s) => s.couponNumber).join(", ")}
              {preview.matchedTotal > preview.sample.length
                ? ` … (${preview.firstMatched} s/d ${preview.lastMatched})`
                : ""}
            </p>
          )}

          {preview.notFoundCount > 0 && (
            <div className="poka-inline-warning" role="status">
              <AlertTriangle size={15} />
              <span>
                {preview.notFoundCount} nomor tidak ditemukan di acara ini:{" "}
                {preview.notFoundSample.join(", ")}
              </span>
            </div>
          )}

          {preview.hadBlocksOnChanged && targetStatus === "INACTIVE" && (
            <p className="poka-preview-note">
              Catatan: Kupon yang dinonaktifkan akan dilepas dari bloknya (`block = kosong`). Setelah selesai menandai kupon tidak terjual, jalankan <strong>Bagi Ulang Blok Otomatis</strong> agar pembagian blok merata.
            </p>
          )}

          {isZeroActiveRisk && (
            <label className="poka-danger-confirm">
              <input
                checked={confirmZeroActive}
                onChange={(e) => setConfirmZeroActive(e.target.checked)}
                type="checkbox"
              />
              <span>
                Saya paham tindakan ini membuat <strong>0 kupon aktif</strong> tersisa untuk diundi.
              </span>
            </label>
          )}
        </div>
      )}
    </form>
  );
}

