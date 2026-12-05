"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Copy,
  Gift,
  Layers,
  MonitorPlay,
  Radio,
  RefreshCw,
  Sparkles,
  Ticket,
  Trophy,
  Tv,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useToast } from "@/components/ui/feedback";
import type { StageSceneMode } from "@/features/events/stage-theme";
import type { OperatorSnapshot } from "./operator-data";
import { getReelStopDurationMs, RollingReveal } from "./rolling-reveal";

type Props = {
  eventId: string;
  initialSnapshot: OperatorSnapshot;
};

const rejectionReasons = [
  { code: "IDENTITY_MISMATCH", label: "Kupon tidak memenuhi verifikasi" },
  { code: "WINNER_ABSENT", label: "Pemenang tidak hadir" },
  { code: "COUPON_INVALID", label: "Kupon tidak dapat divalidasi" },
  { code: "OTHER", label: "Lainnya" },
] as const;

export function OperatorConsole({ eventId, initialSnapshot }: Props) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [selectedPrizeId, setSelectedPrizeId] = useState<string | null>(
    initialSnapshot.nextSlot?.prizeId ?? null,
  );
  const selectedPrizeIdRef = useRef<string | null>(
    initialSnapshot.nextSlot?.prizeId ?? null,
  );
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [freshDrawId, setFreshDrawId] = useState<string | null>(null);
  const [bigScreenEtaMs, setBigScreenEtaMs] = useState<number>(0);
  const [reasonCode, setReasonCode] = useState<string>(
    rejectionReasons[0].code,
  );
  const [reasonNote, setReasonNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [stageBusy, setStageBusy] = useState(false);
  const toast = useToast();

  const pingPresentationStage = useCallback(() => {
    if (typeof BroadcastChannel === "undefined") return;
    try {
      const channel = new BroadcastChannel(`undiin-stage-${eventId}`);
      channel.postMessage({ type: "REFRESH", at: Date.now() });
      channel.close();
    } catch {
      // ignore broadcast errors
    }
  }, [eventId]);

  const presentationHref = snapshot.event.presentationToken
    ? `/presentation/${eventId}?token=${encodeURIComponent(snapshot.event.presentationToken)}`
    : `/presentation/${eventId}`;

  async function handleCopyPresentationLink() {
    try {
      const fullUrl = new URL(
        presentationHref,
        window.location.origin,
      ).toString();
      await navigator.clipboard.writeText(fullUrl);
      setCopiedLink(true);
      toast.success("Tautan rahasia Big Screen disalin ke clipboard.");
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      setError("Gagal menyalin tautan layar Big Screen.");
    }
  }

  async function updateStageScene(command: {
    scene: StageSceneMode;
    spotlightPrizeId?: string | null;
    showWinnersOverlay?: boolean;
  }) {
    setStageBusy(true);
    try {
      const response = await fetch(`/api/events/${eventId}/stage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(command),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error ?? "Perintah panggung gagal dikirim.");
      }
      pingPresentationStage();
      await refresh();
      toast.info("Tampilan layar Big Screen diperbarui.");
    } catch (cause) {
      toast.error(
        cause instanceof Error
          ? cause.message
          : "Gagal mengendalikan layar panggung.",
      );
    } finally {
      setStageBusy(false);
    }
  }

  const refresh = useCallback(
    async (targetPrizeId?: string | null) => {
      const activePrizeId =
        targetPrizeId !== undefined
          ? targetPrizeId
          : selectedPrizeIdRef.current;
      const url = activePrizeId
        ? `/api/events/${eventId}/operator?prizeId=${encodeURIComponent(activePrizeId)}`
        : `/api/events/${eventId}/operator`;
      const response = await fetch(url, {
        cache: "no-store",
      });
      const body = (await response.json()) as
        | OperatorSnapshot
        | { error?: string };
      if (!response.ok) {
        throw new Error(
          "error" in body && body.error
            ? body.error
            : "Status undian tidak dapat dimuat.",
        );
      }
      const nextSnapshot = body as OperatorSnapshot;
      setSnapshot(nextSnapshot);

      if (nextSnapshot.draw) {
        const drawPrizeId = nextSnapshot.nextSlot?.prizeId;
        if (drawPrizeId && drawPrizeId !== selectedPrizeIdRef.current) {
          selectedPrizeIdRef.current = drawPrizeId;
          setSelectedPrizeId(drawPrizeId);
        }
      } else if (
        nextSnapshot.nextSlot?.prizeId &&
        (!selectedPrizeIdRef.current ||
          !nextSnapshot.availablePrizes.some(
            (p) => p.prizeId === selectedPrizeIdRef.current,
          ))
      ) {
        selectedPrizeIdRef.current = nextSnapshot.nextSlot.prizeId;
        setSelectedPrizeId(nextSnapshot.nextSlot.prizeId);
      }
    },
    [eventId],
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!busy) {
        void refresh().catch((cause: unknown) => {
          setError(
            cause instanceof Error
              ? cause.message
              : "Status undian tidak dapat dimuat.",
          );
        });
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [busy, refresh]);

  // Poka-Yoke Anti-Spoiler Countdown synchronized with Big Screen reel duration
  useEffect(() => {
    if (!freshDrawId || !snapshot.draw || snapshot.draw.id !== freshDrawId) {
      setBigScreenEtaMs(0);
      return;
    }
    if (snapshot.draw.status !== "SELECTED") {
      setBigScreenEtaMs(0);
      return;
    }
    const digitCount = Math.max(
      1,
      snapshot.draw.couponNumber.replace(/\D/g, "").length,
    );
    const totalMs =
      getReelStopDurationMs(digitCount - 1, "full", snapshot.draw.prizeTier) +
      300;
    const endAt = Date.now() + totalMs;
    setBigScreenEtaMs(totalMs);

    const interval = window.setInterval(() => {
      const remaining = Math.max(0, endAt - Date.now());
      setBigScreenEtaMs(remaining);
      if (remaining === 0) {
        window.clearInterval(interval);
      }
    }, 200);

    return () => window.clearInterval(interval);
  }, [freshDrawId, snapshot.draw?.id, snapshot.draw?.status, snapshot.draw?.couponNumber, snapshot.draw?.prizeTier]);

  async function handleSelectPrize(prizeId: string) {
    if (busy || prizeId === selectedPrizeId) return;
    setSelectedPrizeId(prizeId);
    selectedPrizeIdRef.current = prizeId;
    await refresh(prizeId);
  }

  async function sendAction(url: string, body?: unknown): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const result = (await response.json()) as {
        error?: string;
        drawOutcome?: string;
        draw?: { id?: string } | null;
        activeDraw?: { id?: string } | null;
      };
      if (!response.ok) {
        throw new Error(result.error ?? "Tindakan tidak dapat diproses.");
      }
      const createdDrawId = result.activeDraw?.id ?? result.draw?.id;
      if (
        result.drawOutcome === "STARTED" &&
        typeof createdDrawId === "string"
      ) {
        setFreshDrawId(createdDrawId);
      }
      pingPresentationStage();
      await refresh();
      return true;
    } catch (cause) {
      let message =
        cause instanceof Error ? cause.message : "Tindakan tidak berhasil.";
      try {
        await refresh();
      } catch {
        message = `${message} Status terbaru belum dapat dimuat.`;
      }
      setError(message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function startDraw() {
    return sendAction(`/api/events/${eventId}/operator`, {
      idempotencyKey: crypto.randomUUID(),
      prizeId: selectedPrizeId ?? snapshot.nextSlot?.prizeId ?? undefined,
    });
  }

  function confirmDraw() {
    if (!snapshot.draw) return;
    return sendAction(`/api/draws/${snapshot.draw.id}/confirm`);
  }

  function finalizeDraw() {
    if (!snapshot.draw) return;
    return sendAction(`/api/draws/${snapshot.draw.id}/finalize`);
  }

  async function rejectDraw(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!snapshot.draw) return;
    const succeeded = await sendAction(
      `/api/draws/${snapshot.draw.id}/reject`,
      {
        reasonCode,
        reasonNote,
      },
    );
    if (!succeeded) return;
    setRejecting(false);
    setReasonNote("");
  }

  const { draw, nextSlot } = snapshot;
  const recentWinners = snapshot.recentWinners ?? [];
  const stageState = snapshot.event.stageState ?? {
    scene: "AUTO" as const,
    spotlightPrizeId: null,
    showWinnersOverlay: false,
    updatedAt: null,
  };
  const activeStep = !nextSlot
    ? 4
    : !draw
      ? 1
      : draw.status === "SELECTED"
        ? 2
        : 3;

  const selectedPrizeOption = useMemo(
    () =>
      snapshot.availablePrizes.find(
        (p) => p.prizeId === (selectedPrizeId ?? nextSlot?.prizeId),
      ) ?? null,
    [snapshot.availablePrizes, selectedPrizeId, nextSlot?.prizeId],
  );

  // Accurate Big Screen Program Monitor telemetry (matches PresentationLive logic)
  const programMonitor = useMemo(() => {
    if (stageState.showWinnersOverlay && !draw) {
      return {
        tone: "overlay" as const,
        badge: "OVERLAY AKTIF",
        title: "Rekap Daftar Pemenang",
        subtitle: `${recentWinners.length > 0 ? "Menampilkan tabel pemenang sah" : "Menampilkan overlay rekap"} di atas layar panggung.`,
        isOverride: true,
      };
    }
    if (draw) {
      if (draw.status === "SELECTED") {
        return {
          tone: "live" as const,
          badge: bigScreenEtaMs > 0 ? "ON AIR · MEMUTAR" : "ON AIR · TERPILIH",
          title: `#${draw.couponNumber}`,
          subtitle:
            bigScreenEtaMs > 0
              ? `Animasi rolling sedang berjalan di Big Screen (~${Math.ceil(bigScreenEtaMs / 1000)} dtk)…`
              : `${draw.prizeName} · Menunggu verifikasi MC`,
          isOverride: false,
        };
      }
      return {
        tone: "live" as const,
        badge: "ON AIR · TERKONFIRMASI",
        title: `#${draw.couponNumber}`,
        subtitle: `${draw.holderName || draw.prizeName} · Siap disahkan (Finalisasi)`,
        isOverride: false,
      };
    }
    if (stageState.scene === "WELCOME") {
      return {
        tone: "override" as const,
        badge: "SCENE · WELCOME LOOP",
        title: "Layar Selamat Datang",
        subtitle:
          "Menampilkan ringkasan acara & carousel hadiah. Memulai undian akan otomatis beralih ke Live Draw.",
        isOverride: true,
      };
    }
    if (stageState.scene === "SPOTLIGHT") {
      const spotlight = snapshot.availablePrizes.find(
        (p) => p.prizeId === stageState.spotlightPrizeId,
      );
      return {
        tone: "override" as const,
        badge: "SCENE · SOROTAN HADIAH",
        title: spotlight?.prizeName ?? nextSlot?.prizeName ?? "Sorotan Hadiah",
        subtitle: "Menyorot hadiah sebelum tombol undian ditekan.",
        isOverride: true,
      };
    }
    return {
      tone: "standby" as const,
      badge: "AUTO · LIVE DRAW",
      title: nextSlot ? "Standby Panggung Undian" : "Semua Hadiah Selesai",
      subtitle: nextSlot
        ? `Siap memutar ${nextSlot.prizeName}`
        : "Menampilkan pemenang terakhir yang disahkan.",
      isOverride: false,
    };
  }, [
    stageState.showWinnersOverlay,
    stageState.scene,
    stageState.spotlightPrizeId,
    draw,
    bigScreenEtaMs,
    recentWinners.length,
    snapshot.availablePrizes,
    nextSlot,
  ]);

  // Safe keyboard shortcuts for stage operation
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        busy ||
        rejecting ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLSelectElement ||
        event.target instanceof HTMLButtonElement
      ) {
        return;
      }

      if (
        event.code === "Space" &&
        !draw &&
        nextSlot &&
        nextSlot.eligibleCount > 0
      ) {
        event.preventDefault();
        void sendAction(`/api/events/${eventId}/operator`, {
          idempotencyKey: crypto.randomUUID(),
          prizeId: selectedPrizeId ?? nextSlot.prizeId ?? undefined,
        });
      } else if (
        (event.key === "c" || event.key === "C") &&
        draw?.status === "SELECTED"
      ) {
        event.preventDefault();
        void sendAction(`/api/draws/${draw.id}/confirm`);
      } else if (
        (event.key === "f" || event.key === "F") &&
        draw?.status === "CONFIRMED"
      ) {
        event.preventDefault();
        void sendAction(`/api/draws/${draw.id}/finalize`);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, rejecting, draw, nextSlot, eventId, selectedPrizeId]);

  const currentPrizeRemaining = selectedPrizeOption?.remainingSlots ?? 1;

  return (
    <div className="operator-deck">
      <div className="operator-deck-header">
        <div>
          <div className="operator-deck-crumb">
            <Link className="operator-back-link" href="/operator">
              <ArrowLeft size={14} /> Pilih acara lain
            </Link>
            <span className="operator-status-chip">
              <Radio size={12} /> {snapshot.event.status === "RUNNING" ? "BERLANGSUNG" : "TERKUNCI"}
            </span>
          </div>
          <h1>Pusat Komando — {snapshot.event.title}</h1>
        </div>
        <div className="event-heading-actions">
          <Link className="button button-quiet" href={`/events/${eventId}`}>
            Detail acara
          </Link>
          <button
            className="button button-quiet"
            onClick={() => void handleCopyPresentationLink()}
            title="Salin tautan rahasia proyektor Big Screen"
            type="button"
          >
            {copiedLink ? <Check size={15} /> : <Copy size={15} />}
            {copiedLink ? "Disalin" : "Salin Link Proyektor"}
          </button>
          <Link
            className="button button-primary"
            href={presentationHref}
            target="_blank"
          >
            <MonitorPlay size={16} /> Buka Big Screen
          </Link>
        </div>
      </div>

      <div className="operator-deck-grid">
        {/* LEFT COLUMN: PRIMARY DRAW CONTROL */}
        <section className="panel operator-deck-main">
          {nextSlot && (
            <div className="operator-stepper compact" aria-label="Tahapan pengundian">
              <div
                className={`operator-step ${activeStep === 1 ? "active" : activeStep > 1 ? "done" : ""}`}
              >
                <span className="operator-step-num">
                  {activeStep > 1 ? "✓" : "1"}
                </span>
                <span>Putar Undian</span>
              </div>
              <div className="operator-step-line" />
              <div
                className={`operator-step ${activeStep === 2 ? "active" : activeStep > 2 ? "done" : ""}`}
              >
                <span className="operator-step-num">
                  {activeStep > 2 ? "✓" : "2"}
                </span>
                <span>Verifikasi</span>
              </div>
              <div className="operator-step-line" />
              <div
                className={`operator-step ${activeStep === 3 ? "active" : ""}`}
              >
                <span className="operator-step-num">3</span>
                <span>Sahkan Pemenang</span>
              </div>
            </div>
          )}

          {/* Single clean Prize Selector (no duplicate dropdown + chip wall) */}
          {!draw && snapshot.availablePrizes.length > 0 && (
            <div className="operator-selector-bar">
              <label className="operator-selector-label" htmlFor="operator-prize-select">
                <Gift size={15} /> Hadiah yang Diundi
              </label>
              <select
                className="operator-prize-dropdown"
                disabled={busy || snapshot.availablePrizes.length <= 1}
                id="operator-prize-select"
                onChange={(e) => void handleSelectPrize(e.target.value)}
                value={selectedPrizeId ?? snapshot.nextSlot?.prizeId ?? ""}
              >
                {snapshot.availablePrizes.map((p) => (
                  <option key={p.prizeId} value={p.prizeId}>
                    Tier {p.tier} — {p.prizeName} (sisa {p.remainingSlots} slot)
                  </option>
                ))}
              </select>
            </div>
          )}

          {nextSlot ? (
            <div className="operator-stage-hero">
              {/* Compact Prize Header */}
              <div className="operator-prize-strip">
                <div className="operator-prize-media">
                  {nextSlot.imageUrl ? (
                    <img alt={nextSlot.prizeName} src={nextSlot.imageUrl} />
                  ) : (
                    <Trophy size={28} />
                  )}
                </div>
                <div className="operator-prize-meta">
                  <div className="operator-prize-badges">
                    <span className={`operator-chip-tier tier-${nextSlot.tier}`}>
                      Tier {nextSlot.tier}
                    </span>
                    <span className="operator-strategy-pill">
                      <Sparkles size={12} /> {nextSlot.strategy}
                    </span>
                    {nextSlot.strategy === "HYBRID" && (
                      <span
                        className="operator-blocks-pill"
                        title={`Blok eligible: ${nextSlot.blocks.join(", ")}`}
                      >
                        <Layers size={12} /> {nextSlot.blocks.length} blok aktif
                      </span>
                    )}
                  </div>
                  <h2>{nextSlot.prizeName}</h2>
                  {nextSlot.description && (
                    <p className="operator-prize-sub">{nextSlot.description}</p>
                  )}
                  <div className="operator-meta-row">
                    <span>
                      <Gift size={14} /> Hadiah ini:{" "}
                      <strong>
                        sisa {currentPrizeRemaining.toLocaleString("id-ID")} slot
                      </strong>{" "}
                      (Total acara:{" "}
                      {snapshot.remainingSlots.toLocaleString("id-ID")} slot)
                    </span>
                    <span>
                      <Ticket size={14} /> Pool:{" "}
                      <strong>
                        {(draw?.poolSize ?? nextSlot.eligibleCount).toLocaleString(
                          "id-ID",
                        )}{" "}
                        kupon aktif
                      </strong>
                    </span>
                  </div>
                </div>
              </div>

              {/* Active Draw Result OR Ready Action */}
              {draw ? (
                <div className="operator-drawn-box compact">
                  <span className="operator-result-label">
                    {draw.status === "SELECTED"
                      ? "NOMOR TERPILIH · MENUNGGU VERIFIKASI MC"
                      : "NOMOR TERKONFIRMASI · SIAP DISAHKAN"}
                  </span>
                  <RollingReveal
                    className="operator-result-number"
                    key={draw.id}
                    mode={freshDrawId === draw.id ? "operator" : "recovery"}
                    number={draw.couponNumber}
                    tier={draw.prizeTier ?? nextSlot.tier}
                  />
                  {draw.holderName && (
                    <strong className="operator-holder-name">
                      {draw.holderName}
                    </strong>
                  )}
                  <small className="operator-draw-meta">
                    {draw.prizeName} · Draw #{draw.sequenceNo}
                    {draw.strategy === "HYBRID" && draw.selectedBlock
                      ? ` · Blok ${draw.selectedBlock}`
                      : ""}
                  </small>

                  {/* Poka-Yoke Anti-Spoiler Big Screen Countdown */}
                  {draw.status === "SELECTED" && bigScreenEtaMs > 0 && (
                    <div className="operator-eta-banner" role="status">
                      <Clock size={15} />
                      <span>
                        Big Screen sedang memutar angka… selesai dalam{" "}
                        <strong>{Math.ceil(bigScreenEtaMs / 1000)} dtk</strong>{" "}
                        (tunggu layar proyektor berhenti agar tidak spoiler)
                      </span>
                    </div>
                  )}
                </div>
              ) : null}

              {/* Primary Stage Actions — ALWAYS ABOVE THE FOLD */}
              <div className="operator-cta-wrap">
                {!draw && (
                  <button
                    className="button button-primary draw-button operator-primary-cta"
                    disabled={busy || nextSlot.eligibleCount === 0}
                    onClick={() => void startDraw()}
                    type="button"
                  >
                    {busy ? "Memproses..." : `Mulai Pengundian — ${nextSlot.prizeName}`}
                    <kbd className="operator-kbd">Space</kbd>
                    {busy ? <RefreshCw size={18} /> : <ArrowRight size={18} />}
                  </button>
                )}

                {draw?.status === "SELECTED" && (
                  <div className="operator-actions">
                    <button
                      className="button button-primary draw-action-large"
                      disabled={busy}
                      onClick={() => void confirmDraw()}
                      type="button"
                    >
                      <Check size={17} /> Konfirmasi Hasil{" "}
                      <kbd className="operator-kbd">C</kbd>
                    </button>
                    <button
                      className="button button-danger draw-action-large"
                      disabled={busy}
                      onClick={() => setRejecting(true)}
                      type="button"
                    >
                      <X size={17} /> Tolak &amp; Undi Ulang
                    </button>
                  </div>
                )}

                {draw?.status === "CONFIRMED" && (
                  <button
                    className="button button-primary draw-button finalize-button operator-primary-cta"
                    disabled={busy}
                    onClick={() => void finalizeDraw()}
                    type="button"
                  >
                    {busy ? "Menyimpan..." : "Finalisasi & Sahkan Pemenang"}
                    <kbd className="operator-kbd">F</kbd>
                    <Check size={18} />
                  </button>
                )}

                {!draw && nextSlot.eligibleCount === 0 && (
                  <p className="operator-disabled-note">
                    Tidak ada kupon eligible untuk slot hadiah ini.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="operator-complete">
              <span className="operator-complete-badge">
                <Trophy size={28} />
              </span>
              <strong>Seluruh slot hadiah telah difinalisasi.</strong>
              <span>
                Hasil resmi telah tersimpan. Lanjutkan ke halaman Hasil &amp;
                Penutupan untuk mengunduh sertifikat dan menyelesaikan acara.
              </span>
              <Link
                className="button button-primary"
                href={`/events/${eventId}/results`}
              >
                Buka Hasil &amp; Penutupan <ArrowRight size={16} />
              </Link>
            </div>
          )}

          {error && (
            <p className="operator-error" role="alert">
              {error}
            </p>
          )}

          {rejecting && draw && (
            <form className="operator-reject-form" onSubmit={rejectDraw}>
              <label>
                Alasan penolakan
                <select
                  onChange={(event) => setReasonCode(event.target.value)}
                  value={reasonCode}
                >
                  {rejectionReasons.map((reason) => (
                    <option key={reason.code} value={reason.code}>
                      {reason.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Catatan audit (wajib)
                <textarea
                  maxLength={1000}
                  onChange={(event) => setReasonNote(event.target.value)}
                  placeholder="Tuliskan alasan verifikasi mengapa kupon ini digugurkan..."
                  required
                  value={reasonNote}
                />
              </label>
              <div className="operator-actions">
                <button
                  className="button button-quiet"
                  onClick={() => setRejecting(false)}
                  type="button"
                >
                  Batal
                </button>
                <button
                  className="button button-danger"
                  disabled={busy || reasonNote.trim().length === 0}
                  type="submit"
                >
                  Tolak &amp; Undi Ulang
                </button>
              </div>
            </form>
          )}
        </section>

        {/* RIGHT COLUMN: LIVE PROGRAM MONITOR + STAGE DIRECTOR + RECENT WINNERS */}
        <aside className="operator-deck-side">
          <section className="panel operator-director-card">
            <div className="operator-monitor-screen" data-tone={programMonitor.tone}>
              <div className="operator-monitor-top">
                <span className="operator-onair-pill">
                  <span className="operator-onair-dot" />
                  {programMonitor.badge}
                </span>
                <span className="operator-monitor-label">
                  <Tv size={13} /> BIG SCREEN LIVE
                </span>
              </div>
              <div className="operator-monitor-body">
                <strong>{programMonitor.title}</strong>
                <small>{programMonitor.subtitle}</small>
              </div>
              {programMonitor.isOverride && (
                <div className="operator-monitor-warn">
                  <AlertTriangle size={13} />
                  <span>
                    Layar proyektor sedang di mode manual. Klik{" "}
                    <strong>Live Draw</strong> untuk kembali ke panggung undian.
                  </span>
                </div>
              )}
            </div>

            <div className="operator-director-grid">
              <button
                className={`operator-scene-btn ${stageState.scene === "AUTO" && !stageState.showWinnersOverlay ? "active" : ""}`}
                disabled={stageBusy}
                onClick={() =>
                  void updateStageScene({
                    scene: "AUTO",
                    spotlightPrizeId: null,
                    showWinnersOverlay: false,
                  })
                }
                type="button"
              >
                <Radio size={14} />
                <span>Live Draw</span>
              </button>
              <button
                className={`operator-scene-btn ${stageState.scene === "WELCOME" && !stageState.showWinnersOverlay ? "active" : ""}`}
                disabled={stageBusy}
                onClick={() =>
                  void updateStageScene({
                    scene: "WELCOME",
                    spotlightPrizeId: null,
                    showWinnersOverlay: false,
                  })
                }
                type="button"
              >
                <Sparkles size={14} />
                <span>Welcome Loop</span>
              </button>
              <button
                className={`operator-scene-btn ${stageState.scene === "SPOTLIGHT" && !stageState.showWinnersOverlay ? "active" : ""}`}
                disabled={stageBusy || !nextSlot?.prizeId}
                onClick={() =>
                  void updateStageScene({
                    scene: "SPOTLIGHT",
                    spotlightPrizeId:
                      selectedPrizeId ?? nextSlot?.prizeId ?? null,
                    showWinnersOverlay: false,
                  })
                }
                type="button"
              >
                <Gift size={14} />
                <span>Sorot Hadiah</span>
              </button>
              <button
                className={`operator-scene-btn ${stageState.showWinnersOverlay ? "active" : ""}`}
                disabled={stageBusy}
                onClick={() =>
                  void updateStageScene({
                    scene: stageState.scene,
                    spotlightPrizeId: stageState.spotlightPrizeId,
                    showWinnersOverlay: !stageState.showWinnersOverlay,
                  })
                }
                type="button"
              >
                <Trophy size={14} />
                <span>
                  {stageState.showWinnersOverlay
                    ? "Tutup Rekap"
                    : "Rekap Pemenang"}
                </span>
              </button>
            </div>
          </section>

          <section className="panel operator-recent-card">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">RIWAYAT TERBARU</p>
                <h2>Pemenang Sah Terakhir</h2>
              </div>
              <Link
                className="text-link"
                href={`/events/${eventId}/results`}
              >
                Semua hasil →
              </Link>
            </div>
            {recentWinners.length === 0 ? (
              <p className="operator-recent-empty">
                Belum ada pemenang yang disahkan pada acara ini.
              </p>
            ) : (
              <ul className="operator-recent-list">
                {recentWinners.map((w) => (
                  <li className="operator-recent-item" key={w.drawId}>
                    <span className="operator-recent-num">
                      #{w.couponNumber}
                    </span>
                    <div className="operator-recent-info">
                      <strong>{w.holderName || `Kupon ${w.couponNumber}`}</strong>
                      <small>
                        {w.prizeName}
                        {w.blockKey ? ` · Blok ${w.blockKey}` : ""}
                      </small>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
