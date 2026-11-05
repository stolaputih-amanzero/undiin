"use client";

import { Maximize, Minimize, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { RollingReveal } from "./rolling-reveal";
import type { getEventForPresentation } from "./operator-data";

type PresentationSnapshot = NonNullable<
  Awaited<ReturnType<typeof getEventForPresentation>>
>;

type Props = {
  eventId: string;
  initialSnapshot: PresentationSnapshot;
};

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
          timer = window.setTimeout(poll, 3000);
        }
      }
    };

    timer = window.setTimeout(poll, 3000);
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
      }
    : finalized
      ? {
          id: finalized.drawId,
          number: finalized.couponNumber,
          holderName: finalized.holderName,
          prizeName: finalized.prizeName,
          status: "FINALIZED" as const,
        }
      : null;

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
    <main className="presentation-page">
      <div className="presentation-topline">
        <span className="presentation-demo">
          <span /> LAYAR PRESENTASI · BACA SAJA
        </span>
        <button
          aria-label={fullscreen ? "Keluar dari layar penuh" : "Layar penuh"}
          className="presentation-fullscreen"
          onClick={() => void toggleFullscreen()}
          type="button"
        >
          {fullscreen ? <Minimize size={17} /> : <Maximize size={17} />}
        </button>
      </div>
      <div className="presentation-content">
        <div className="presentation-brand">
          <span className="presentation-brand-icon">
            <Sparkles size={20} />
          </span>
          UNDian<span className="presentation-brand-dot">.</span>
        </div>
        <p className="presentation-overline">
          {activeDraw
            ? activeDraw.status === "SELECTED"
              ? "HASIL TERPILIH · MENUNGGU KONFIRMASI"
              : "HASIL DIKONFIRMASI"
            : rejected
              ? "HASIL DITOLAK · MENUNGGU UNDIAN ULANG"
              : event.status === "RUNNING"
                ? "PENGUNDIAN BERLANGSUNG"
                : event.status === "COMPLETED"
                  ? "PENGUNDIAN SELESAI"
                  : event.status === "ARCHIVED"
                    ? "ARSIP ACARA"
                    : "ACARA TERKUNCI"}
        </p>
        <h1>{event.title}</h1>
        <p className="presentation-subtitle">
          Rayakan kebersamaan, bawa pulang hadiah istimewa.
        </p>
        <div className="presentation-prize-label">
          <Sparkles size={16} />{" "}
          {displayedWinner
            ? displayedWinner.status === "FINALIZED"
              ? "PEMENANG RESMI"
              : "NOMOR TERPILIH"
            : rejected
              ? "UNDIAN ULANG"
              : "PEMENANG TERBARU"}
        </div>
        {displayedWinner ? (
          <>
            <RollingReveal
              className="presentation-number"
              key={displayedWinner.id}
              mode={freshDrawId === displayedWinner.id ? "full" : "recovery"}
              number={displayedWinner.number}
            />
            <div className="presentation-winner">
              <span>
                {displayedWinner.status === "FINALIZED"
                  ? "Selamat kepada"
                  : "Hasil terpilih"}
              </span>
              <strong>
                {displayedWinner.holderName || displayedWinner.number}
              </strong>
              <small>Pemenang {displayedWinner.prizeName}</small>
            </div>
          </>
        ) : (
          <div className="presentation-winner">
            <span>
              {rejected
                ? "Hasil sebelumnya telah ditolak"
                : "Belum ada pemenang yang difinalisasi"}
            </span>
            <strong>
              {rejected ? "Menunggu undian ulang" : "Menunggu hasil undian"}
            </strong>
            <small>
              {rejected
                ? "Hasil berikutnya akan tampil setelah dipilih oleh server."
                : "Nomor pemenang akan tampil setelah proses pengundian."}
            </small>
          </div>
        )}
      </div>
      <div className="presentation-footer">
        <span>Undian yang transparan dan terpercaya</span>
        <span>
          <span className="presentation-live-dot" />
          {syncError ? "Sinkronisasi terganggu" : "Sinkronisasi aktif"}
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
