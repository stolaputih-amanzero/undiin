"use client";

import {
  Award,
  Maximize,
  Minimize,
  RotateCcw,
  Sparkles,
  Trophy,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { RollingReveal } from "./rolling-reveal";
import type { getEventForPresentation } from "./operator-data";

type PresentationSnapshot = NonNullable<
  Awaited<ReturnType<typeof getEventForPresentation>>
>;

type Props = {
  eventId: string;
  initialSnapshot: PresentationSnapshot;
};

const CONFETTI_PIECES = Array.from({ length: 36 }, (_, index) => ({
  id: index,
  left: `${(index * 97) % 100}%`,
  delay: `${((index * 17) % 30) * 0.12}s`,
  duration: `${3.6 + ((index * 13) % 25) * 0.12}s`,
  colorIndex: (index % 5) + 1,
}));

export function PresentationLive({ eventId, initialSnapshot }: Props) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const lastDrawId = useRef(initialSnapshot.latestDraw?.id ?? null);
  const [freshDrawId, setFreshDrawId] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [controlError, setControlError] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);

  const refresh = useCallback(
    async (signal: AbortSignal) => {
      const response = await fetch(`/api/events/${eventId}/presentation`, {
        cache: "no-store",
        signal,
      });
      const body = (await response.json()) as
        PresentationSnapshot | { error?: string };
      if (!response.ok) {
        throw new Error(
          "error" in body && body.error
            ? body.error
            : "Status layar presentasi tidak dapat dimuat.",
        );
      }
      const nextSnapshot = body as PresentationSnapshot;
      if (
        nextSnapshot.latestDraw?.status === "SELECTED" &&
        nextSnapshot.latestDraw.id !== lastDrawId.current
      ) {
        setFreshDrawId(nextSnapshot.latestDraw.id);
      }
      lastDrawId.current = nextSnapshot.latestDraw?.id ?? null;
      setSnapshot(nextSnapshot);
      setSyncError(null);
    },
    [eventId],
  );

  useEffect(() => {
    let timer: number | undefined;
    let active = true;
    let request: AbortController | undefined;

    const poll = async () => {
      request = new AbortController();
      try {
        if (document.visibilityState === "visible") {
          await refresh(request.signal);
        }
      } catch (cause) {
        if (active && !request.signal.aborted) {
          setSyncError(
            cause instanceof Error
              ? cause.message
              : "Status layar presentasi tidak dapat dimuat.",
          );
        }
      } finally {
        if (active) {
          timer = window.setTimeout(poll, 1200);
        }
      }
    };

    timer = window.setTimeout(poll, 1200);
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
      request?.abort();
    };
  }, [refresh]);

  useEffect(() => {
    const updateFullscreen = () => {
      setFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", updateFullscreen);
    return () =>
      document.removeEventListener("fullscreenchange", updateFullscreen);
  }, []);

  const { event, latestDraw, latestWinner } = snapshot;
  const activeDraw =
    latestDraw?.status === "SELECTED" || latestDraw?.status === "CONFIRMED"
      ? latestDraw
      : null;
  const rejected = latestDraw?.status === "REJECTED";
  const finalized = latestDraw?.status === "FINALIZED" ? latestWinner : null;
  const displayedWinner = activeDraw
    ? {
        id: activeDraw.id,
        number: activeDraw.couponNumber ?? "—",
        holderName: activeDraw.holderName,
        prizeName: activeDraw.prizeName,
        status: activeDraw.status,
        selectedBlock: activeDraw.selectedBlock,
      }
    : finalized
      ? {
          id: finalized.drawId,
          number: finalized.couponNumber,
          holderName: finalized.holderName,
          prizeName: finalized.prizeName,
          status: "FINALIZED" as const,
          selectedBlock: latestDraw?.selectedBlock ?? null,
        }
      : null;

  const isCelebration =
    displayedWinner?.status === "FINALIZED" ||
    displayedWinner?.status === "CONFIRMED";
  const stageMode = displayedWinner
    ? displayedWinner.status === "FINALIZED"
      ? "finalized"
      : displayedWinner.status === "CONFIRMED"
        ? "confirmed"
        : "selected"
    : rejected
      ? "rejected"
      : "standby";

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setControlError(null);
        return;
      }
      await document.documentElement.requestFullscreen();
      setControlError(null);
    } catch (cause) {
      setControlError(
        cause instanceof Error
          ? cause.message
          : "Mode layar penuh tidak dapat diaktifkan.",
      );
    }
  }

  return (
    <main className={`presentation-page stage-${stageMode}`}>
      <div className="presentation-spotlight" aria-hidden="true" />
      {isCelebration && (
        <div className="presentation-confetti" aria-hidden="true">
          {CONFETTI_PIECES.map((piece) => (
            <span
              className={`confetti-piece confetti-color-${piece.colorIndex}`}
              key={piece.id}
              style={
                {
                  "--confetti-left": piece.left,
                  "--confetti-delay": piece.delay,
                  "--confetti-duration": piece.duration,
                } as CSSProperties
              }
            />
          ))}
        </div>
      )}

      <div className="presentation-topline">
        <span className="presentation-demo">
          <span /> LIVE STAGE · LAYAR PRESENTASI RESMI
        </span>
        <button
          aria-label={fullscreen ? "Keluar dari layar penuh" : "Layar penuh"}
          className="presentation-fullscreen"
          onClick={() => void toggleFullscreen()}
          title={fullscreen ? "Keluar dari layar penuh" : "Layar penuh"}
          type="button"
        >
          {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
        </button>
      </div>

      <div className="presentation-content">
        <div className="presentation-brand">
          <span className="presentation-brand-icon">
            <Sparkles size={20} />
          </span>
          UNDiin<span className="presentation-brand-dot">.</span>
        </div>

        <p className="presentation-overline">
          {activeDraw
            ? activeDraw.status === "SELECTED"
              ? "HASIL TERPILIH · MENUNGGU KONFIRMASI"
              : "HASIL DIKONFIRMASI · SIAP DISAHKAN"
            : rejected
              ? "HASIL DITOLAK · MENUNGGU UNDIAN ULANG"
              : event.status === "RUNNING"
                ? "PENGUNDIAN BERLANGSUNG"
                : event.status === "COMPLETED"
                  ? "PENGUNDIAN SELESAI"
                  : event.status === "ARCHIVED"
                    ? "ARSIP ACARA RESMI"
                    : "PANGGUNG SIAP · ACARA TERKUNCI"}
        </p>

        <h1>{event.title}</h1>
        <p className="presentation-subtitle">
          Rayakan kebersamaan, bawa pulang hadiah istimewa.
        </p>

        <div className="presentation-prize-label">
          {displayedWinner?.status === "FINALIZED" ? (
            <Trophy size={18} />
          ) : rejected ? (
            <RotateCcw size={18} />
          ) : (
            <Sparkles size={18} />
          )}{" "}
          {displayedWinner
            ? displayedWinner.status === "FINALIZED"
              ? `PEMENANG RESMI · ${displayedWinner.prizeName}`
              : `MENGUNDI HADIAH · ${displayedWinner.prizeName}`
            : rejected
              ? `UNDIAN ULANG${latestDraw?.prizeName ? ` · ${latestDraw.prizeName}` : ""}`
              : "MENUNGGU SESI UNDIAN DIMULAI"}
        </div>

        {displayedWinner ? (
          <>
            <div className="presentation-reel-stage">
              <RollingReveal
                className="presentation-number"
                key={displayedWinner.id}
                mode={freshDrawId === displayedWinner.id ? "full" : "recovery"}
                number={displayedWinner.number}
              />
            </div>

            <div className="presentation-winner">
              <span className="presentation-winner-kicker">
                {displayedWinner.status === "FINALIZED" ? (
                  <>
                    <Award size={16} /> Selamat kepada Pemenang Resmi
                  </>
                ) : displayedWinner.status === "CONFIRMED" ? (
                  <>
                    <Sparkles size={16} /> Terverifikasi · Menunggu Pengesahan
                  </>
                ) : (
                  "Hasil Terpilih · Sedang Diverifikasi"
                )}
              </span>
              <strong>
                {displayedWinner.holderName || displayedWinner.number}
              </strong>
              <div className="presentation-winner-badges">
                <small className="presentation-winner-prize">
                  <Trophy size={15} /> Pemenang {displayedWinner.prizeName}
                </small>
                {displayedWinner.holderName && (
                  <small className="presentation-winner-coupon">
                    Kupon #{displayedWinner.number}
                  </small>
                )}
                {displayedWinner.selectedBlock && (
                  <small className="presentation-winner-coupon">
                    Blok {displayedWinner.selectedBlock}
                  </small>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="presentation-winner presentation-standby-card">
            <span className="presentation-winner-kicker">
              {rejected
                ? "Hasil sebelumnya telah ditolak"
                : "Belum ada pemenang yang difinalisasi"}
            </span>
            <strong>
              {rejected ? "Menunggu undian ulang" : "Menunggu hasil undian"}
            </strong>
            <small>
              {rejected
                ? "Hasil berikutnya akan tampil secara langsung setelah dipilih oleh server."
                : "Siapkan kupon Anda! Nomor pemenang akan segera berputar di layar utama."}
            </small>
          </div>
        )}
      </div>

      <div className="presentation-footer">
        <span>Undian yang transparan, adil, dan terverifikasi server</span>
        <span>
          <span className="presentation-live-dot" />
          {syncError ? "Sinkronisasi terganggu" : "Sinkronisasi langsung aktif"}
        </span>
      </div>
      {syncError && (
        <p className="presentation-sync-error" role="status">
          {syncError}
        </p>
      )}
      {controlError && (
        <p className="presentation-sync-error" role="alert">
          {controlError}
        </p>
      )}
    </main>
  );
}
