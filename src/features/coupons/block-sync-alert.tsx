"use client";

import { AlertTriangle, Layers, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/ui/feedback";

type Props = {
  eventId: string;
  canEdit: boolean;
  drawStrategy: "RANDOM" | "HYBRID";
  activeCount: number;
  hybridPrizeSlots: number;
  currentBlockCount: number;
  missingBlockCount: number;
  minBlockSize: number;
  maxBlockSize: number;
};

export function BlockSyncAlert({
  eventId,
  canEdit,
  drawStrategy,
  activeCount,
  hybridPrizeSlots,
  currentBlockCount,
  missingBlockCount,
  minBlockSize,
  maxBlockSize,
}: Props) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  if (!canEdit || drawStrategy !== "HYBRID" || activeCount === 0) {
    return null;
  }

  const targetBlocks =
    hybridPrizeSlots > 0
      ? Math.min(hybridPrizeSlots, activeCount)
      : Math.min(Math.max(2, currentBlockCount || 2), activeCount);

  const hasMissingBlocks = missingBlockCount > 0;
  const mismatchPrizeSlots =
    hybridPrizeSlots > 0 && currentBlockCount !== targetBlocks;
  const isUnbalanced =
    currentBlockCount > 1 && maxBlockSize - minBlockSize > 1;

  if (!hasMissingBlocks && !mismatchPrizeSlots && !isUnbalanced) {
    return null;
  }

  const reasons: string[] = [];
  if (hasMissingBlocks) {
    reasons.push(
      `${missingBlockCount.toLocaleString("id-ID")} kupon aktif belum memiliki blok`,
    );
  }
  if (mismatchPrizeSlots) {
    reasons.push(
      `jumlah blok (${currentBlockCount}) belum sesuai slot hadiah Hybrid (${targetBlocks})`,
    );
  }
  if (isUnbalanced) {
    reasons.push(
      `isi antar blok tidak merata (${minBlockSize.toLocaleString("id-ID")}–${maxBlockSize.toLocaleString("id-ID")} kupon/blok)`,
    );
  }

  async function handleSyncNow() {
    setBusy(true);
    try {
      const res = await fetch(`/api/events/${eventId}/coupons/auto-blocks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          blockCount: targetBlocks,
          autoSyncBlocks: true,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        preview?: {
          activeCount: number;
          blockCount: number;
          minPerBlock: number;
          maxPerBlock: number;
        };
      };
      if (!res.ok || !data.preview) {
        throw new Error(data.error ?? "Gagal menyinkronkan blok.");
      }
      toast.success(
        `Blok disinkronkan: ${data.preview.activeCount.toLocaleString("id-ID")} kupon aktif → ${data.preview.blockCount} blok (${data.preview.minPerBlock === data.preview.maxPerBlock ? data.preview.minPerBlock : `${data.preview.minPerBlock}–${data.preview.maxPerBlock}`} kupon/blok).`,
      );
      router.refresh();
    } catch (cause) {
      toast.error(
        cause instanceof Error ? cause.message : "Gagal menyinkronkan blok.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="block-sync-alert-banner" role="status">
      <span className="block-sync-alert-icon">
        <AlertTriangle size={18} />
      </span>
      <div className="block-sync-alert-copy">
        <strong>Pembagian blok perlu disinkronkan</strong>
        <small>
          Terdeteksi {reasons.join(" dan ")}. Klik sinkronkan agar seluruh kupon
          aktif terbagi merata ke {targetBlocks} blok.
        </small>
      </div>
      <button
        className="button button-primary button-xs"
        disabled={busy}
        onClick={() => void handleSyncNow()}
        type="button"
      >
        {busy ? (
          <>
            <Loader2 className="spin" size={13} /> Menyinkronkan...
          </>
        ) : (
          <>
            <Layers size={13} /> Sinkronkan Blok Sekarang
          </>
        )}
      </button>
    </div>
  );
}

