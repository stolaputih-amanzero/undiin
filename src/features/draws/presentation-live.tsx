"use client";

import {
  Award,
  EyeOff,
  Gift,
  Maximize,
  Minimize,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PresentationCelebrationCanvas } from "./celebration-canvas";
import { RollingReveal } from "./rolling-reveal";
import {
  getAudioContext,
  playOrchestralFanfare,
  playReelTickSound,
  playRevealStingSound,
  playVerifiedChimeSound,
  preloadStageAudio,
  startRollingTensionSound,
  type RollingTensionController,
} from "./sound-effects";
import type { getEventForPresentation } from "./operator-data";

type PresentationSnapshot = NonNullable<
  Awaited<ReturnType<typeof getEventForPresentation>>
>;

type Props = {
  eventId: string;
  initialSnapshot: PresentationSnapshot;
  presentationToken?: string | null;
};

export function PresentationLive({
  eventId,
  initialSnapshot,
  presentationToken,
}: Props) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [completedDrawIds, setCompletedDrawIds] = useState<Set<string>>(() => {
    const set = new Set<string>();
    if (
      initialSnapshot.latestDraw?.id &&
      (initialSnapshot.latestDraw.status === "FINALIZED" ||
        initialSnapshot.latestDraw.status === "CONFIRMED")
    ) {
      set.add(initialSnapshot.latestDraw.id);
    }
    return set;
  });

  const [soundMuted, setSoundMuted] = useState(false);
  const [showResults, setShowResults] = useState(
    Boolean(initialSnapshot.event.stageState?.showWinnersOverlay),
  );
  const [chromeVisible, setChromeVisible] = useState(true);
  const [showcaseIndex, setShowcaseIndex] = useState(0);
  const [confettiBurst, setConfettiBurst] = useState<number>(0);
  const [revealFlashKey, setRevealFlashKey] = useState<number>(0);
  const [impactClass, setImpactClass] = useState<
    "" | "stage-impact-tick" | "stage-impact-climax"
  >("");
  const [simulationActive, setSimulationActive] = useState(false);
  const [simulationKey, setSimulationKey] = useState(0);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [controlError, setControlError] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const tensionRef = useRef<RollingTensionController | null>(null);
  const impactTimerRef = useRef<number | undefined>(undefined);

  // Auto unlock Web Audio on first user interaction with the presentation window
  const unlockAudio = useCallback(() => {
    try {
      getAudioContext();
    } catch {
      // Audio autoplay policy handled
    }
  }, []);

  const etagRef = useRef<string | null>(null);

  const refresh = useCallback(
    async (signal: AbortSignal) => {
      const endpoint = presentationToken
        ? `/api/events/${eventId}/presentation?token=${encodeURIComponent(presentationToken)}`
        : `/api/events/${eventId}/presentation`;
      const headers: HeadersInit = {};
      if (etagRef.current) {
        headers["If-None-Match"] = etagRef.current;
      }

      const response = await fetch(endpoint, {
        cache: "no-store",
        headers,
        signal,
      });
      if (response.status === 304) {
        setSyncError(null);
        return;
      }
      const nextEtag = response.headers.get("ETag");
      if (nextEtag) {
        etagRef.current = nextEtag;
      }
      const body = (await response.json()) as
        | PresentationSnapshot
        | { error?: string };
      if (!response.ok) {
        throw new Error(
          "error" in body && body.error
            ? body.error
            : "Status layar presentasi tidak dapat dimuat.",
        );
      }
      const nextSnapshot = body as PresentationSnapshot;
      setSnapshot(nextSnapshot);
      setSyncError(null);
    },
    [eventId, presentationToken],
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

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(`undiin-stage-${eventId}`);
      channel.onmessage = () => {
        if (!active) return;
        const instantController = new AbortController();
        void refresh(instantController.signal).catch(() => {});
      };
    }

    timer = window.setTimeout(poll, 1200);
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
      request?.abort();
      channel?.close();
    };
  }, [eventId, refresh]);

  // Auto-hide broadcast chrome after 2.5s of cursor inactivity
  useEffect(() => {
    let hideTimer: number | undefined;

    const wakeChrome = () => {
      setChromeVisible(true);
      if (hideTimer !== undefined) window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => {
        setChromeVisible(false);
      }, 2500);
    };

    wakeChrome();
    window.addEventListener("mousemove", wakeChrome, { passive: true });
    window.addEventListener("pointerdown", wakeChrome, { passive: true });
    window.addEventListener("keydown", wakeChrome);

    return () => {
      if (hideTimer !== undefined) window.clearTimeout(hideTimer);
      window.removeEventListener("mousemove", wakeChrome);
      window.removeEventListener("pointerdown", wakeChrome);
      window.removeEventListener("keydown", wakeChrome);
    };
  }, []);

  useEffect(() => {
    const updateFullscreen = () => {
      setFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", updateFullscreen);
    return () =>
      document.removeEventListener("fullscreenchange", updateFullscreen);
  }, []);

  const { event, latestDraw, latestWinner, animationConfig } = snapshot;
  const finalizedWinners = snapshot.finalizedWinners ?? [];
  const stagePrizes = snapshot.stagePrizes ?? [];
  const totalPrizeQuantity = stagePrizes.reduce(
    (sum, prize) => sum + prize.quantity,
    0,
  );
  const activeCouponCount = snapshot.activeCouponCount ?? 0;
  const stageState = event.stageState ?? {
    scene: "AUTO",
    spotlightPrizeId: null,
    showWinnersOverlay: false,
    updatedAt: null,
  };
  const stageTheme = event.theme ?? {
    preset: "royal-obsidian",
    tagline: "Rayakan kebersamaan, bawa pulang hadiah istimewa.",
  };

  // Sync remote Wall-of-Winners toggle when operator updates stageState
  const lastStageUpdatedRef = useRef<string | null>(stageState.updatedAt);
  useEffect(() => {
    if (
      stageState.updatedAt &&
      stageState.updatedAt !== lastStageUpdatedRef.current
    ) {
      lastStageUpdatedRef.current = stageState.updatedAt;
      setShowResults(Boolean(stageState.showWinnersOverlay));
    }
  }, [stageState.updatedAt, stageState.showWinnersOverlay]);

  // Cycle prizes smoothly when WELCOME scene is active
  useEffect(() => {
    if (stageState.scene !== "WELCOME" || stagePrizes.length <= 1) return;
    const interval = window.setInterval(() => {
      setShowcaseIndex((prev) => (prev + 1) % stagePrizes.length);
    }, 4200);
    return () => window.clearInterval(interval);
  }, [stageState.scene, stagePrizes.length]);
  const activeDraw =
    latestDraw?.status === "SELECTED" || latestDraw?.status === "CONFIRMED"
      ? latestDraw
      : null;
  const rejected = latestDraw?.status === "REJECTED";
  const finalized = latestDraw?.status === "FINALIZED" ? latestWinner : null;

  const displayedWinner = useMemo(() => {
    if (activeDraw) {
      return {
        id: activeDraw.id,
        number: activeDraw.couponNumber ?? "—",
        holderName: activeDraw.holderName,
        prizeName: activeDraw.prizeName,
        prizeImageUrl: activeDraw.prizeImageUrl,
        prizeDescription: activeDraw.prizeDescription,
        prizeTier: activeDraw.prizeTier,
        status: activeDraw.status,
        selectedBlock: activeDraw.selectedBlock,
      };
    }
    if (finalized) {
      return {
        id: finalized.drawId,
        number: finalized.couponNumber,
        holderName: finalized.holderName,
        prizeName: finalized.prizeName,
        prizeImageUrl: finalized.prizeImageUrl,
        prizeDescription: finalized.prizeDescription,
        prizeTier: finalized.prizeTier,
        status: "FINALIZED" as const,
        selectedBlock: latestDraw?.selectedBlock ?? null,
      };
    }
    return null;
  }, [activeDraw, finalized, latestDraw?.selectedBlock]);

  // Draw is currently rolling its suspense reel (either genuine live draw or on-demand simulation)
  const isRolling = displayedWinner
    ? simulationActive ||
      (displayedWinner.status === "SELECTED" &&
        !completedDrawIds.has(displayedWinner.id))
    : false;

  const isResultsVisible = showResults && !isRolling;
  const showRemoteWelcome =
    stageState.scene === "WELCOME" && !activeDraw && !isRolling;
  const spotlightPrize =
    stageState.scene === "SPOTLIGHT" && !activeDraw && !isRolling
      ? (stagePrizes.find((p) => p.id === stageState.spotlightPrizeId) ??
        stagePrizes[0] ??
        null)
      : null;
  const showcasedPrize =
    stagePrizes.length > 0
      ? stagePrizes[showcaseIndex % stagePrizes.length]
      : null;

  const stageMode = displayedWinner
    ? isRolling
      ? "selected"
      : displayedWinner.status === "FINALIZED"
        ? "finalized"
        : displayedWinner.status === "CONFIRMED"
          ? "confirmed"
          : "selected"
    : rejected
      ? "rejected"
      : "standby";

  async function toggleFullscreen() {
    unlockAudio();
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

  function toggleSound() {
    unlockAudio();
    setSoundMuted((prev) => !prev);
  }

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === "h" || e.key === "H") {
        e.preventDefault();
        setShowResults((prev) => !prev);
      } else if (e.key === "Escape") {
        setShowResults(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const triggerConfetti = useCallback(() => {
    if (animationConfig?.confettiEnabled ?? true) {
      setConfettiBurst((prev) => prev + 1);
    }
  }, [animationConfig?.confettiEnabled]);

  useEffect(() => {
    return () => {
      if (impactTimerRef.current !== undefined) {
        window.clearTimeout(impactTimerRef.current);
      }
    };
  }, []);

  const triggerStageImpact = useCallback(
    (type: "stage-impact-tick" | "stage-impact-climax", durationMs: number) => {
      if (impactTimerRef.current !== undefined) {
        window.clearTimeout(impactTimerRef.current);
      }
      // Reset briefly so rapid consecutive ticks re-trigger CSS keyframe
      setImpactClass("");
      window.requestAnimationFrame(() => {
        setImpactClass(type);
        impactTimerRef.current = window.setTimeout(() => {
          setImpactClass("");
        }, durationMs);
      });
    },
    [],
  );

  const lastObservedStatusRef = useRef<string | null>(
    initialSnapshot.latestDraw?.status ?? null,
  );
  const lastObservedDrawIdRef = useRef<string | null>(
    initialSnapshot.latestDraw?.id ?? null,
  );

  useEffect(() => {
    const currentDrawId = latestDraw?.id ?? null;
    const currentStatus = latestDraw?.status ?? null;

    if (currentDrawId !== lastObservedDrawIdRef.current) {
      lastObservedDrawIdRef.current = currentDrawId;
      lastObservedStatusRef.current = currentStatus;
      return;
    }

    // Same draw, operator transitioned status:
    // - CONFIRMED: subtle verification chime only (no confetti/fanfare repeat)
    // - FINALIZED: single grand climax (fanfare + flash + shake + confetti/fireworks)
    if (currentStatus !== lastObservedStatusRef.current) {
      lastObservedStatusRef.current = currentStatus;

      if (currentStatus === "CONFIRMED") {
        if (!soundMuted && (animationConfig?.soundEnabled ?? true)) {
          playVerifiedChimeSound();
        }
      } else if (currentStatus === "FINALIZED") {
        triggerConfetti();
        setRevealFlashKey((prev) => prev + 1);
        triggerStageImpact("stage-impact-climax", 680);
        if (!soundMuted && (animationConfig?.soundEnabled ?? true)) {
          playOrchestralFanfare(
            undefined,
            latestDraw?.prizeTier,
            animationConfig?.fanfareAudioUrl,
          );
        }
      }
    }
  }, [
    latestDraw?.id,
    latestDraw?.status,
    latestDraw?.prizeTier,
    triggerConfetti,
    triggerStageImpact,
    soundMuted,
    animationConfig?.soundEnabled,
    animationConfig?.fanfareAudioUrl,
  ]);

  // Preload custom studio audio files into browser cache for zero-latency playback
  useEffect(() => {
    preloadStageAudio([
      animationConfig?.rollingAudioUrl,
      animationConfig?.lockAudioUrl,
      animationConfig?.fanfareAudioUrl,
    ]);
  }, [
    animationConfig?.rollingAudioUrl,
    animationConfig?.lockAudioUrl,
    animationConfig?.fanfareAudioUrl,
  ]);

  // Continuous escalating suspense audio bed while reels are rolling
  const soundActive = !soundMuted && (animationConfig?.soundEnabled ?? true);
  useEffect(() => {
    if (isRolling && soundActive) {
      tensionRef.current?.stop();
      tensionRef.current = startRollingTensionSound(
        displayedWinner?.prizeTier,
        animationConfig?.rollingAudioUrl,
      );
      return () => {
        tensionRef.current?.stop();
        tensionRef.current = null;
      };
    }
    tensionRef.current?.stop();
    tensionRef.current = null;
  }, [
    isRolling,
    soundActive,
    displayedWinner?.prizeTier,
    animationConfig?.rollingAudioUrl,
    simulationKey,
  ]);

  const handleDigitStop = useCallback(
    (digitIndex: number) => {
      const totalDigits =
        displayedWinner?.number.replace(/\D/g, "").length || 4;
      if (!soundMuted && (animationConfig?.soundEnabled ?? true)) {
        playReelTickSound(
          digitIndex,
          totalDigits,
          displayedWinner?.prizeTier,
          animationConfig?.lockAudioUrl,
        );
        tensionRef.current?.escalate(digitIndex, totalDigits);
      }
      triggerStageImpact("stage-impact-tick", 240);
    },
    [
      displayedWinner?.number,
      displayedWinner?.prizeTier,
      soundMuted,
      animationConfig?.soundEnabled,
      animationConfig?.lockAudioUrl,
      triggerStageImpact,
    ],
  );

  const handleFinalSuspense = useCallback(() => {
    if (!soundMuted && (animationConfig?.soundEnabled ?? true)) {
      tensionRef.current?.finalSuspense();
    }
  }, [soundMuted, animationConfig?.soundEnabled]);

  const handleComplete = useCallback(() => {
    tensionRef.current?.stop();
    tensionRef.current = null;
    const wasSimulation = simulationActive;
    setSimulationActive(false);
    if (displayedWinner) {
      setCompletedDrawIds((prev) => new Set(prev).add(displayedWinner.id));
    }

    if (wasSimulation) {
      // Simulation ("Simulasi Putar") plays full climax so organizers can preview everything
      if (!soundMuted && (animationConfig?.soundEnabled ?? true)) {
        playOrchestralFanfare(
          undefined,
          displayedWinner?.prizeTier,
          animationConfig?.fanfareAudioUrl,
        );
      }
      setRevealFlashKey((prev) => prev + 1);
      triggerStageImpact("stage-impact-climax", 680);
      triggerConfetti();
      return;
    }

    // Live Draw (SELECTED): play crisp reveal sting + impact only;
    // full fanfare + confetti/fireworks fire once when operator finalizes (FINALIZED).
    if (!soundMuted && (animationConfig?.soundEnabled ?? true)) {
      playRevealStingSound();
    }
    triggerStageImpact("stage-impact-climax", 680);
  }, [
    simulationActive,
    displayedWinner,
    soundMuted,
    animationConfig,
    triggerConfetti,
    triggerStageImpact,
  ]);

  const handleReplaySimulation = () => {
    unlockAudio();
    setSimulationKey((prev) => prev + 1);
    setSimulationActive(true);
  };

  return (
    <main
      className={`presentation-page stage-${stageMode} ${isRolling ? "stage-rolling" : ""} ${impactClass} ${!chromeVisible && !isResultsVisible ? "chrome-hidden" : ""}`}
      data-stage-theme={stageTheme.preset}
      onClick={unlockAudio}
    >
      <div className="presentation-spotlight" aria-hidden="true" />
      <div className="presentation-beam presentation-beam-left" aria-hidden="true" />
      <div className="presentation-beam presentation-beam-right" aria-hidden="true" />
      {revealFlashKey > 0 && (
        <div
          aria-hidden="true"
          className="presentation-reveal-flash"
          key={revealFlashKey}
        />
      )}
      <PresentationCelebrationCanvas
        burstId={confettiBurst}
        isRolling={isRolling}
        soundEnabled={!soundMuted && (animationConfig?.soundEnabled ?? true)}
        tier={displayedWinner?.prizeTier ?? latestDraw?.prizeTier}
      />

      <div
        className={`presentation-topline ${chromeVisible || isResultsVisible ? "visible" : "auto-hidden"}`}
      >
        <span className="presentation-demo">
          <span /> LIVE STAGE · LAYAR PRESENTASI RESMI
        </span>
        <div className="presentation-topline-actions">
          <button
            aria-label={
              isResultsVisible
                ? "Sembunyikan rekap hasil pemenang undian"
                : "Tampilkan rekap hasil pemenang undian"
            }
            className={`presentation-topline-btn presentation-results-btn ${
              isResultsVisible ? "results-active" : ""
            }`}
            onClick={() => setShowResults((prev) => !prev)}
            title="Tampilkan / Sembunyikan Rekap Hasil Undian (Tekan H)"
            type="button"
          >
            {isResultsVisible ? <EyeOff size={16} /> : <Trophy size={16} />}
            <span>
              {isResultsVisible
                ? "Tutup Rekap"
                : `Rekap Pemenang (${finalizedWinners.length})`}
            </span>
            <span className="presentation-key-hint">H</span>
          </button>
          {displayedWinner && (
            <button
              aria-label="Uji simulasi animasi undian panggung"
              className="presentation-topline-btn presentation-simulate-btn"
              disabled={isRolling}
              onClick={handleReplaySimulation}
              title="Uji simulasi animasi rolling reveal nomor pemenang"
              type="button"
            >
              <RotateCcw className={isRolling ? "spin" : ""} size={16} />
              <span>{isRolling ? "Memutar..." : "Simulasi Putar"}</span>
            </button>
          )}
          <button
            aria-label={
              soundMuted ? "Aktifkan audio panggung" : "Bisukan audio panggung"
            }
            className={`presentation-topline-btn presentation-sound-btn ${
              soundMuted ? "sound-muted" : "sound-active"
            }`}
            onClick={toggleSound}
            title={
              soundMuted ? "Aktifkan audio panggung" : "Bisukan audio panggung"
            }
            type="button"
          >
            {soundMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            <span>{soundMuted ? "Audio Bisu" : "Audio Panggung Aktif"}</span>
          </button>
          <button
            aria-label={fullscreen ? "Keluar dari layar penuh" : "Layar penuh"}
            className="presentation-topline-btn presentation-fullscreen"
            onClick={() => void toggleFullscreen()}
            title={fullscreen ? "Keluar dari layar penuh" : "Layar penuh"}
            type="button"
          >
            {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
          </button>
        </div>
      </div>

      <div
        className={`presentation-content ${
          showRemoteWelcome
            ? "presentation-content-welcome"
            : spotlightPrize
              ? "presentation-content-spotlight"
              : ""
        }`}
      >
        {showRemoteWelcome ? (
          <div className="presentation-welcome-gala">
            <div className="presentation-welcome-left">
              {event.logoUrl ? (
                <div className="presentation-event-logo">
                  <img alt={event.title} src={event.logoUrl} />
                </div>
              ) : (
                <div className="presentation-brand">
                  <span className="presentation-brand-icon">
                    <Sparkles size={20} />
                  </span>
                  UNDiin<span className="presentation-brand-dot">.</span>
                </div>
              )}
              <p className="presentation-overline">
                SELAMAT DATANG · ACARA RESMI
              </p>
              <h1 className="presentation-welcome-title">{event.title}</h1>
              <p className="presentation-welcome-tagline">
                {stageTheme.tagline}
              </p>

              <div className="presentation-welcome-metrics-2x2">
                <div className="presentation-welcome-stat">
                  <span>KUPON TERDAFTAR</span>
                  <strong>{activeCouponCount.toLocaleString("id-ID")}</strong>
                </div>
                <div className="presentation-welcome-stat">
                  <span>JENIS HADIAH</span>
                  <strong>{stagePrizes.length.toLocaleString("id-ID")}</strong>
                </div>
                <div className="presentation-welcome-stat stat-gold">
                  <span>JUMLAH HADIAH</span>
                  <strong>{totalPrizeQuantity.toLocaleString("id-ID")}</strong>
                </div>
                <div className="presentation-welcome-stat">
                  <span>PEMENANG SAH</span>
                  <strong>
                    {finalizedWinners.length.toLocaleString("id-ID")}
                  </strong>
                </div>
              </div>
            </div>

            {showcasedPrize && (
              <div
                className="presentation-welcome-showcase"
                key={showcasedPrize.id}
              >
                <div className="presentation-showcase-top">
                  <span className="presentation-spotlight-badge">
                    <Sparkles size={13} /> TIER {showcasedPrize.tier} ·{" "}
                    {showcasedPrize.category || "HADIAH UNDIAN"}
                  </span>
                  {stagePrizes.length > 1 && (
                    <span className="presentation-showcase-counter">
                      {(showcaseIndex % stagePrizes.length) + 1} /{" "}
                      {stagePrizes.length}
                    </span>
                  )}
                </div>

                <div className="presentation-showcase-pedestal">
                  <div className="presentation-pedestal-halo" aria-hidden="true" />
                  {showcasedPrize.imageUrl ? (
                    <img
                      alt={showcasedPrize.name}
                      className="presentation-showcase-hero-img"
                      src={showcasedPrize.imageUrl}
                    />
                  ) : (
                    <span className="presentation-showcase-fallback">
                      <Gift size={64} />
                    </span>
                  )}
                </div>

                <div className="presentation-showcase-copy">
                  <strong>{showcasedPrize.name}</strong>
                  <small>
                    {showcasedPrize.description ||
                      `${showcasedPrize.quantity} unit hadiah istimewa siap diperebutkan.`}
                  </small>
                  <span className="presentation-unit-pill">
                    <Trophy size={14} /> {showcasedPrize.quantity} UNIT TERSEDIA
                  </span>
                </div>

                {stagePrizes.length > 1 && (
                  <div className="presentation-showcase-progress">
                    <div
                      className="presentation-showcase-progress-bar"
                      key={`bar-${showcasedPrize.id}`}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        ) : spotlightPrize ? (
          <div className="presentation-spotlight-gala">
            <div className="presentation-spotlight-topbar">
              {event.logoUrl ? (
                <img
                  alt={event.title}
                  className="presentation-spotlight-mini-logo"
                  src={event.logoUrl}
                />
              ) : (
                <span className="presentation-brand-icon">
                  <Sparkles size={16} />
                </span>
              )}
              <span className="presentation-spotlight-event-name">
                {event.title}
              </span>
            </div>

            <div className="presentation-spotlight-hero" key={spotlightPrize.id}>
              <div className="presentation-spotlight-media">
                <div className="presentation-pedestal-halo featured" aria-hidden="true" />
                {spotlightPrize.imageUrl ? (
                  <img
                    alt={spotlightPrize.name}
                    className="presentation-spotlight-hero-img"
                    src={spotlightPrize.imageUrl}
                  />
                ) : (
                  <span className="presentation-showcase-fallback featured">
                    <Trophy size={88} />
                  </span>
                )}
              </div>

              <div className="presentation-spotlight-details">
                <span className="presentation-spotlight-kicker">
                  <Sparkles size={15} /> SOROTAN HADIAH · TIER{" "}
                  {spotlightPrize.tier} · SIAP DIUNDI SEGERA
                </span>
                <h2 className="presentation-spotlight-hero-title">
                  {spotlightPrize.name}
                </h2>
                <p className="presentation-spotlight-hero-desc">
                  {spotlightPrize.description ||
                    `${spotlightPrize.quantity} unit hadiah resmi menanti pemenang beruntung pada sesi undian berikutnya.`}
                </p>
                <div className="presentation-spotlight-stats">
                  <div className="presentation-spotlight-stat-box highlight">
                    <span>JUMLAH UNIT</span>
                    <strong>{spotlightPrize.quantity} UNIT</strong>
                  </div>
                  <div className="presentation-spotlight-stat-box">
                    <span>KATEGORI</span>
                    <strong>
                      {spotlightPrize.category || `TIER ${spotlightPrize.tier}`}
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
            {event.logoUrl ? (
              <div className="presentation-event-logo">
                <img alt={event.title} src={event.logoUrl} />
              </div>
            ) : (
              <div className="presentation-brand">
                <span className="presentation-brand-icon">
                  <Sparkles size={20} />
                </span>
                UNDiin<span className="presentation-brand-dot">.</span>
              </div>
            )}

            <p className="presentation-overline">
              {activeDraw
                ? isRolling
                  ? "MEMUTAR NOMOR ACAK · MEMILIH PEMENANG"
                  : activeDraw.status === "SELECTED"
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
            <p className="presentation-subtitle">{stageTheme.tagline}</p>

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

            {displayedWinner?.prizeDescription && (
              <p className="presentation-prize-desc">
                {displayedWinner.prizeDescription}
              </p>
            )}

            {displayedWinner?.prizeImageUrl && (
              <div className="presentation-prize-image-wrap">
                <img
                  alt={displayedWinner.prizeName}
                  className="presentation-prize-image"
                  src={displayedWinner.prizeImageUrl}
                />
              </div>
            )}

            {displayedWinner ? (
              <>
                <div className="presentation-reel-stage">
                  <RollingReveal
                    className="presentation-number"
                    key={`${displayedWinner.id}-${simulationKey}`}
                    mode={isRolling ? "full" : "recovery"}
                    number={displayedWinner.number}
                    onComplete={handleComplete}
                    onDigitStop={handleDigitStop}
                    onFinalSuspense={handleFinalSuspense}
                    tier={displayedWinner.prizeTier}
                  />
                </div>

                {isRolling ? (
                  <div className="presentation-rolling-card">
                    <div className="presentation-rolling-badge">
                      <Sparkles className="presentation-spin-icon" size={20} />
                      <span>MEMUTAR NOMOR ACAK...</span>
                    </div>
                    <p className="presentation-rolling-hint">
                      {displayedWinner.prizeTier === 1
                        ? "★ PENGUNDIAN HADIAH UTAMA (GRAND PRIZE) ★"
                        : displayedWinner.prizeTier === 2
                          ? "★ PENGUNDIAN HADIAH UTAMA ★"
                          : "Menentukan kupon pemenang beruntung..."}
                    </p>
                  </div>
                ) : (
                  <div className="presentation-winner-row">
                    <div className="presentation-winner presentation-winner-revealed">
                      <span className="presentation-winner-kicker">
                        {displayedWinner.status === "FINALIZED" ? (
                          <>
                            <Award size={16} /> Selamat kepada Pemenang Resmi
                          </>
                        ) : displayedWinner.status === "CONFIRMED" ? (
                          <>
                            <Sparkles size={16} /> Terverifikasi · Menunggu
                            Pengesahan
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
                          <Trophy size={15} /> Pemenang{" "}
                          {displayedWinner.prizeName}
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
                    {displayedWinner.status === "FINALIZED" &&
                      latestWinner?.winnerPhotoUrl && (
                        <div className="presentation-winner-stage-photo">
                          <img
                            alt={`Foto ${displayedWinner.holderName || "Pemenang"}`}
                            src={latestWinner.winnerPhotoUrl}
                          />
                          <span>Dokumentasi Penyerahan</span>
                        </div>
                      )}
                  </div>
                )}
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
          </>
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

      {/* OVERLAY REKAP HASIL UNDIAN (VIEW / HIDE) */}
      {isResultsVisible && (
        <div
          aria-label="Rekap Hasil Undian Resmi"
          aria-modal="true"
          className="presentation-results-backdrop"
          onClick={() => setShowResults(false)}
          role="dialog"
        >
          <div
            className="presentation-results-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="presentation-results-header">
              <div className="presentation-results-titles">
                <span className="presentation-results-eyebrow">
                  <Trophy size={14} /> REKAP HASIL RESMI · {event.title}
                </span>
                <h2>Daftar Pemenang Disahkan</h2>
                <span className="presentation-results-count-pill">
                  {finalizedWinners.length} Hadiah Telah Disahkan
                </span>
              </div>
              <button
                className="presentation-results-close-btn"
                onClick={() => setShowResults(false)}
                title="Tutup Rekap (Esc / H)"
                type="button"
              >
                <X size={18} />
                <span>Tutup [Esc]</span>
              </button>
            </div>

            <div className="presentation-results-body">
              {finalizedWinners.length === 0 ? (
                <div className="presentation-results-empty">
                  <div className="presentation-empty-icon">
                    <Trophy size={42} />
                  </div>
                  <strong>Belum ada hadiah yang difinalisasi</strong>
                  <p>
                    Setiap kupon yang diundi dan disahkan oleh operator akan
                    otomatis tercatat dan dapat dilihat di sini.
                  </p>
                </div>
              ) : (
                <div className="presentation-results-grid">
                  {finalizedWinners.map((w) => (
                    <div
                      className={`presentation-winner-card tier-${w.prizeTier}`}
                      key={w.drawId}
                    >
                      <div className="presentation-winner-card-top">
                        <span
                          className={`presentation-tier-tag tier-${w.prizeTier}`}
                        >
                          Tier {w.prizeTier}
                        </span>
                        <span className="presentation-winner-seq">
                          Undian #{w.sequenceNo}
                        </span>
                      </div>

                      <div className="presentation-winner-prize-info">
                        {w.prizeImageUrl ? (
                          <img
                            alt={w.prizeName}
                            className="presentation-winner-prize-thumb"
                            src={w.prizeImageUrl}
                          />
                        ) : (
                          <span className="presentation-winner-prize-fallback">
                            <Gift size={18} />
                          </span>
                        )}
                        <strong className="presentation-winner-prize-title">
                          {w.prizeName}
                        </strong>
                      </div>

                      <div className="presentation-winner-coupon-box">
                        <span className="presentation-winner-coupon-label">
                          NOMOR KUPON PEMENANG
                        </span>
                        <span className="presentation-winner-coupon-val">
                          {w.couponNumber}
                        </span>
                      </div>

                      <div className="presentation-winner-footer">
                        <span className="presentation-winner-holder">
                          {w.holderName || "Pemegang Kupon"}
                        </span>
                        {w.blockKey && (
                          <span className="presentation-winner-block-tag">
                            Blok {w.blockKey}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
