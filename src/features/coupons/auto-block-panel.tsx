"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Layers,
  Loader2,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { FormEvent } from "react";

type BlockPreviewRow = {
  blockKey: string;
  count: number;
  firstCoupon: string;
  lastCoupon: string;
};

type AutoBlockPreview = {
  activeCount: number;
  inactiveCount: number;
  hybridPrizeSlots: number;
  blockCount: number;
  minPerBlock: number;
  maxPerBlock: number;
  blocks: BlockPreviewRow[];
};

type Props = {
  eventId: string;
  canEdit: boolean;
  drawStrategy: "RANDOM" | "HYBRID";
  hybridCategories: string[];
  hybridPrizeSlots: number;
  activeCount: number;
  inactiveCount: number;
  currentBlockCount: number;
  missingBlockCount: number;
  initialAutoSyncBlocks?: boolean;
};

export function AutoBlockPanel({
  eventId,
  canEdit,
  drawStrategy,
  hybridCategories,
  hybridPrizeSlots,
  activeCount,
  inactiveCount,
  currentBlockCount,
  missingBlockCount,
  initialAutoSyncBlocks = false,
}: Props) {
  const router = useRouter();
  const recommendedBlocks =
    hybridPrizeSlots > 0 && activeCount > 0
      ? Math.min(hybridPrizeSlots, activeCount)
      : activeCount > 0
        ? Math.min(10, activeCount)
        : 1;

  const [blockCountInput, setBlockCountInput] = useState(
    String(recommendedBlocks),
  );
  const [autoSyncBlocks, setAutoSyncBlocks] = useState(initialAutoSyncBlocks);
  const [preview, setPreview] = useState<AutoBlockPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const parsedBlockCount = Number(blockCountInput);

  // Poka-Yoke live validation & formula preview
  const liveCalc = useMemo(() => {
    if (activeCount === 0) {
      return {
        valid: false,
        error: "Belum ada kupon berstatus AKTIF untuk dibagi ke blok.",
        summary: null,
      };
    }
    if (
      !blockCountInput.trim() ||
      !Number.isInteger(parsedBlockCount) ||
      parsedBlockCount < 1
    ) {
      return {
        valid: false,
        error: "Jumlah blok harus berupa bilangan bulat minimal 1.",
        summary: null,
      };
    }
    if (parsedBlockCount > activeCount) {
      return {
        valid: false,
        error: `Jumlah blok (${parsedBlockCount}) tidak boleh melebihi jumlah kupon aktif (${activeCount.toLocaleString("id-ID")}).`,
        summary: null,
      };
    }
    const base = Math.floor(activeCount / parsedBlockCount);
    const rem = activeCount % parsedBlockCount;
    const perBlockText =
      rem === 0
        ? `tepat ${base.toLocaleString("id-ID")} kupon/blok`
        : `${base.toLocaleString("id-ID")}–${(base + 1).toLocaleString("id-ID")} kupon/blok (selisih maks. 1 kupon)`;

    return {
      valid: true,
      error: null,
      summary: `${activeCount.toLocaleString("id-ID")} kupon aktif ÷ ${parsedBlockCount} blok = ${perBlockText}`,
    };
  }, [activeCount, blockCountInput, parsedBlockCount]);

  async function submit(dryRun: boolean) {
    if (!liveCalc.valid) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`/api/events/${eventId}/coupons/auto-blocks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          blockCount: parsedBlockCount,
          autoSyncBlocks,
          dryRun,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        preview?: AutoBlockPreview;
      };
      if (data.preview) {
        setPreview(data.preview);
      }
      if (!res.ok) {
        throw new Error(data.error ?? "Gagal membagi blok otomatis.");
      }
      if (!dryRun && data.preview) {
        setPreview(null);
        setSuccess(
          `${data.preview.activeCount.toLocaleString("id-ID")} kupon aktif berhasil dibagi merata ke ${data.preview.blockCount} blok (${data.preview.minPerBlock === data.preview.maxPerBlock ? `${data.preview.minPerBlock}` : `${data.preview.minPerBlock}–${data.preview.maxPerBlock}`} kupon/blok).`,
        );
        router.refresh();
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Gagal membagi blok otomatis.",
      );
    } finally {
      setBusy(false);
    }
  }

  function handlePreviewSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void submit(true);
  }

  if (!canEdit) {
    return (
      <p className="event-locked-note">
        Pembagian blok tidak dapat diubah setelah acara dikunci.
      </p>
    );
  }

  const needsRebalance =
    drawStrategy === "HYBRID" &&
    activeCount > 0 &&
    (missingBlockCount > 0 ||
      (hybridPrizeSlots > 0 && currentBlockCount !== Math.min(hybridPrizeSlots, activeCount)));

  return (
    <form className="poka-panel-form" onSubmit={handlePreviewSubmit}>
      <div className="poka-helper-strip">
        <span>
          Strategi: <strong>{drawStrategy}</strong> (kategori:{" "}
          <strong>{hybridCategories.join(", ")}</strong>)
        </span>
        <span>
          Total slot hadiah Hybrid:{" "}
          <strong>{hybridPrizeSlots.toLocaleString("id-ID")} slot</strong> · Blok
          aktif saat ini: <strong>{currentBlockCount}</strong>
        </span>
      </div>

      {needsRebalance && (
        <div className="poka-inline-warning" role="status">
          <AlertTriangle size={16} />
          <span>
            {missingBlockCount > 0
              ? `Masih ada ${missingBlockCount.toLocaleString("id-ID")} kupon aktif yang belum memiliki blok.`
              : `Jumlah blok saat ini (${currentBlockCount}) belum sinkron dengan total slot hadiah Hybrid (${hybridPrizeSlots} slot).`}{" "}
            Disarankan untuk menjalankan pembagian blok otomatis sebelum mengunci acara.
          </span>
        </div>
      )}

      <div className="poka-autoblock-row">
        <label className="form-field poka-block-input-field">
          Jumlah blok tujuan
          <input
            disabled={activeCount === 0}
            inputMode="numeric"
            max={Math.max(1, activeCount)}
            min={1}
            onChange={(e) => {
              const cleaned = e.target.value.replace(/[^\d]/g, "");
              setBlockCountInput(cleaned);
              setPreview(null);
              setError(null);
              setSuccess(null);
            }}
            required
            step={1}
            type="number"
            value={blockCountInput}
          />
        </label>

        {hybridPrizeSlots > 0 && activeCount > 0 && (
          <button
            className="button button-quiet button-xs poka-recommend-btn"
            onClick={() => {
              setBlockCountInput(
                String(Math.min(hybridPrizeSlots, activeCount)),
              );
              setPreview(null);
              setError(null);
            }}
            type="button"
          >
            <Sparkles size={13} />
            Sesuai Slot Hybrid ({Math.min(hybridPrizeSlots, activeCount)} blok)
          </button>
        )}
      </div>

      <label className="poka-inline-checkbox">
        <input
          checked={autoSyncBlocks}
          disabled={busy || activeCount === 0}
          onChange={(e) => {
            setAutoSyncBlocks(e.target.checked);
            setSuccess(null);
          }}
          type="checkbox"
        />
        <span>
          <strong>Auto-sinkronkan blok</strong> setiap kali ada perubahan kupon
          (tambah/aktif/nonaktif/edit rentang) atau perubahan jumlah hadiah
        </span>
      </label>

      {liveCalc.summary && (
        <div className="poka-formula-pill">
          <Layers size={15} />
          <span>
            {liveCalc.summary}
            {inactiveCount > 0
              ? ` (${inactiveCount.toLocaleString("id-ID")} kupon tidak terjual otomatis dikecualikan)`
              : ""}
          </span>
        </div>
      )}

      {liveCalc.error && (
        <div className="poka-inline-warning" role="alert">
          <ShieldAlert size={16} />
          <span>{liveCalc.error}</span>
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
          disabled={busy || !liveCalc.valid}
          type="submit"
        >
          {busy ? (
            <>
              <Loader2 className="spin" size={14} /> Menghitung...
            </>
          ) : (
            <>
              <Eye size={14} /> Pratinjau Pembagian Blok
            </>
          )}
        </button>

        {preview && (
          <button
            className="button button-primary"
            disabled={busy}
            onClick={() => void submit(false)}
            type="button"
          >
            {busy
              ? "Menerapkan..."
              : `Terapkan ${preview.blockCount} Blok ke ${preview.activeCount.toLocaleString("id-ID")} Kupon Aktif`}
          </button>
        )}
      </div>

      {preview && (
        <div className="poka-preview-box">
          <div className="poka-preview-metrics">
            <div>
              <span>Kupon Aktif Dibagi</span>
              <strong>{preview.activeCount.toLocaleString("id-ID")}</strong>
            </div>
            <div>
              <span>Dikecualikan (Nonaktif)</span>
              <strong>{preview.inactiveCount.toLocaleString("id-ID")}</strong>
            </div>
            <div>
              <span>Jumlah Blok</span>
              <strong>{preview.blockCount} blok</strong>
            </div>
            <div>
              <span>Kupon per Blok</span>
              <strong>
                {preview.minPerBlock === preview.maxPerBlock
                  ? preview.minPerBlock.toLocaleString("id-ID")
                  : `${preview.minPerBlock.toLocaleString("id-ID")}–${preview.maxPerBlock.toLocaleString("id-ID")}`}
              </strong>
            </div>
          </div>

          <div className="poka-block-preview-grid">
            {preview.blocks.slice(0, 12).map((b) => (
              <div className="poka-block-chip" key={b.blockKey}>
                <strong>{b.blockKey}</strong>
                <span>
                  {b.firstCoupon} – {b.lastCoupon}
                </span>
                <small>{b.count.toLocaleString("id-ID")} kupon</small>
              </div>
            ))}
            {preview.blocks.length > 12 && (
              <div className="poka-block-chip poka-block-chip-more">
                <strong>+{preview.blocks.length - 12} blok lainnya</strong>
                <span>
                  hingga {preview.blocks.at(-1)?.blockKey} (
                  {preview.blocks.at(-1)?.firstCoupon} –{" "}
                  {preview.blocks.at(-1)?.lastCoupon})
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </form>
  );
}

