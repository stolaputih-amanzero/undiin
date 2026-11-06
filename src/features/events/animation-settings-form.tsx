"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Monitor,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { saveAnimationSettings } from "./actions";
import type { EventFormState } from "./form-schema";
import { playOrchestralFanfare } from "../draws/sound-effects";

const initialState: EventFormState = {};

function ConfettiCanvasPreview({ onClose }: { onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId: number;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", handleResize);

    const colors = [
      "#f59e0b", // Gold
      "#10b981", // Emerald
      "#ec4899", // Pink
      "#3b82f6", // Blue
      "#8b5cf6", // Purple
      "#06b6d4", // Cyan
      "#f43f5e", // Rose
      "#fbbf24", // Yellow
      "#ffffff", // Shimmer white
    ];

    type Particle = {
      x: number;
      y: number;
      vx: number;
      vy: number;
      size: number;
      color: string;
      rotation: number;
      rotationSpeed: number;
      wobble: number;
      wobbleSpeed: number;
      shape: "rect" | "circle" | "streamer";
      opacity: number;
    };

    const particles: Particle[] = [];

    // Cannon 1: Left-bottom blast arching right
    for (let i = 0; i < 75; i++) {
      const angle = -Math.PI / 4 + (Math.random() - 0.5) * 0.55;
      const speed = 14 + Math.random() * 18;
      particles.push({
        x: width * 0.08,
        y: height * 0.96,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 8 + Math.random() * 8,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 0.25,
        wobble: Math.random() * Math.PI * 2,
        wobbleSpeed: 0.08 + Math.random() * 0.12,
        shape:
          Math.random() > 0.45
            ? "rect"
            : Math.random() > 0.5
              ? "streamer"
              : "circle",
        opacity: 1,
      });
    }

    // Cannon 2: Right-bottom blast arching left
    for (let i = 0; i < 75; i++) {
      const angle = (-3 * Math.PI) / 4 + (Math.random() - 0.5) * 0.55;
      const speed = 14 + Math.random() * 18;
      particles.push({
        x: width * 0.92,
        y: height * 0.96,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 8 + Math.random() * 8,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 0.25,
        wobble: Math.random() * Math.PI * 2,
        wobbleSpeed: 0.08 + Math.random() * 0.12,
        shape:
          Math.random() > 0.45
            ? "rect"
            : Math.random() > 0.5
              ? "streamer"
              : "circle",
        opacity: 1,
      });
    }

    // Shower from top across the entire width
    for (let i = 0; i < 90; i++) {
      particles.push({
        x: Math.random() * width,
        y: -20 - Math.random() * (height * 0.5),
        vx: (Math.random() - 0.5) * 2.5,
        vy: 2.5 + Math.random() * 4.5,
        size: 7 + Math.random() * 8,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 0.2,
        wobble: Math.random() * Math.PI * 2,
        wobbleSpeed: 0.06 + Math.random() * 0.1,
        shape: Math.random() > 0.35 ? "rect" : "circle",
        opacity: 1,
      });
    }

    const startTime = performance.now();
    const duration = 4600; // 4.6 seconds

    const render = (now: number) => {
      const elapsed = now - startTime;
      ctx.clearRect(0, 0, width, height);

      particles.forEach((p) => {
        // Physics update
        p.x += p.vx + Math.sin(p.wobble) * 1.8;
        p.y += p.vy;
        p.vx *= 0.985;
        p.vy += 0.34; // Gravity
        p.rotation += p.rotationSpeed;
        p.wobble += p.wobbleSpeed;

        if (elapsed > 3200) {
          p.opacity = Math.max(0, 1 - (elapsed - 3200) / 1400);
        }

        ctx.save();
        ctx.globalAlpha = p.opacity;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);

        ctx.fillStyle = p.color;

        if (p.shape === "rect") {
          ctx.fillRect(-p.size / 2, -p.size, p.size, p.size * 1.8);
        } else if (p.shape === "streamer") {
          ctx.fillRect(-p.size / 3, -p.size * 1.4, p.size * 0.65, p.size * 2.6);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      });

      if (elapsed < duration) {
        animId = requestAnimationFrame(render);
      } else {
        onClose();
      }
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", handleResize);
    };
  }, [onClose]);

  return (
    <div className="settings-confetti-stage">
      <div className="settings-confetti-banner">
        <span className="confetti-banner-icon">🎉</span>
        <div className="confetti-banner-text">
          <strong>Simulasi Hujan Confetti Aktif</strong>
          <small>
            Efek selebrasi visual panggung Big Screen saat kupon pemenang sah diumumkan
          </small>
        </div>
        <button
          className="confetti-banner-close"
          onClick={onClose}
          type="button"
        >
          Tutup
        </button>
      </div>
      <canvas
        ref={canvasRef}
        style={{
          position: "fixed",
          inset: 0,
          width: "100vw",
          height: "100vh",
          pointerEvents: "none",
          zIndex: 99998,
        }}
      />
    </div>
  );
}

export function AnimationSettingsForm({
  eventId,
  soundEnabled,
  confettiEnabled,
}: {
  eventId: string;
  soundEnabled: boolean;
  confettiEnabled: boolean;
}) {
  const [state, formAction, pending] = useActionState(
    saveAnimationSettings,
    initialState,
  );

  const [sound, setSound] = useState(soundEnabled);
  const [confetti, setConfetti] = useState(confettiEnabled);
  const [testingSound, setTestingSound] = useState(false);
  const [testingConfetti, setTestingConfetti] = useState(false);

  // Synthesize a dramatic, majestic orchestral fanfare via Web Audio API
  const handleTestSound = () => {
    setTestingSound(true);
    playOrchestralFanfare(() => setTestingSound(false));
  };

  return (
    <form action={formAction} className="event-form elevated-settings-form">
      <input name="eventId" type="hidden" value={eventId} />

      {/* Feature 1: Sound FX Card */}
      <div className="settings-feature-card">
        <div className="settings-feature-card-left">
          <div
            className={`settings-feature-icon-badge ${
              sound ? "icon-badge-indigo" : "icon-badge-slate"
            }`}
          >
            {sound ? <Volume2 size={20} /> : <VolumeX size={20} />}
          </div>
          <div className="settings-feature-content">
            <div className="settings-feature-title-row">
              <strong>Efek Suara Acara (Audio FX)</strong>
              <span
                className={`status-pill ${
                  sound ? "status-active" : "status-inactive"
                }`}
              >
                <span />
                {sound ? "Audio Aktif" : "Audio Dimatikan"}
              </span>
            </div>
            <p className="settings-feature-description">
              Memutar drumroll ketukan reel saat digit berputar dan fanfare orkestra megah saat nomor pemenang sah terkunci di Big Screen.
            </p>
            <div className="settings-test-action-wrap">
              <button
                className="button button-quiet button-xs settings-test-btn"
                disabled={testingSound}
                onClick={handleTestSound}
                type="button"
              >
                <Volume2 className={testingSound ? "spin" : ""} size={13} />
                {testingSound
                  ? "🔊 Memutar Fanfare Pemenang..."
                  : "Uji Suara Fanfare Megah"}
              </button>
            </div>
          </div>
        </div>

        <label
          aria-label="Toggle efek suara"
          className="settings-switch-label"
        >
          <input
            checked={sound}
            className="settings-switch-input"
            onChange={(e) => setSound(e.target.checked)}
            type="checkbox"
          />
          <span className="settings-switch-slider" />
        </label>
        <input
          name="soundEnabled"
          type="hidden"
          value={sound ? "true" : "false"}
        />
      </div>

      {/* Feature 2: Confetti Card */}
      <div className="settings-feature-card">
        <div className="settings-feature-card-left">
          <div
            className={`settings-feature-icon-badge ${
              confetti ? "icon-badge-amber" : "icon-badge-slate"
            }`}
          >
            <Sparkles size={20} />
          </div>
          <div className="settings-feature-content">
            <div className="settings-feature-title-row">
              <strong>Animasi Hujan Confetti</strong>
              <span
                className={`status-pill ${
                  confetti ? "status-active" : "status-inactive"
                }`}
              >
                <span />
                {confetti ? "Confetti Aktif" : "Confetti Nonaktif"}
              </span>
            </div>
            <p className="settings-feature-description">
              Menghujani layar Big Screen dengan taburan partikel pita confetti warna-warni bertebaran ketika pemenang sah berhasil diumumkan.
            </p>
            <div className="settings-test-action-wrap">
              <button
                className="button button-quiet button-xs settings-test-btn"
                disabled={testingConfetti}
                onClick={() => setTestingConfetti(true)}
                type="button"
              >
                <Sparkles size={13} />
                {testingConfetti
                  ? "🎉 Menampilkan Hujan Confetti..."
                  : "Uji Animasi Confetti"}
              </button>
            </div>
          </div>
        </div>

        <label
          aria-label="Toggle animasi confetti"
          className="settings-switch-label"
        >
          <input
            checked={confetti}
            className="settings-switch-input"
            onChange={(e) => setConfetti(e.target.checked)}
            type="checkbox"
          />
          <span className="settings-switch-slider" />
        </label>
        <input
          name="confettiEnabled"
          type="hidden"
          value={confetti ? "true" : "false"}
        />
      </div>

      {/* Feature 3: Big Screen Presentation Mode Preview */}
      <div className="settings-presentation-preview-card">
        <div className="settings-preview-header">
          <div className="settings-preview-title">
            <Monitor size={17} />
            <span>Mode Tampilan Layar Panggung (Big Screen)</span>
          </div>
          <span className="settings-preview-tag">Rolling Reveal Digit</span>
        </div>

        <div className="settings-preview-stage">
          <div className="settings-preview-reel-mock">
            <span className="settings-reel-chip lock">#</span>
            <span className="settings-reel-chip lock">0</span>
            <span className="settings-reel-chip lock">4</span>
            <span className="settings-reel-chip active">2</span>
            <span className="settings-reel-chip rolling">?</span>
            <span className="settings-reel-chip rolling">?</span>
          </div>
          <p className="settings-preview-caption">
            Digit diundi berputar dari <strong>kiri ke kanan</strong> secara dramatis. Pengaturan animasi ini murni pengalaman visual/audio penonton, tanpa mengubah algoritma pemilihan kupon.
          </p>
        </div>
      </div>

      {/* Fullscreen Celebration Confetti Portal (Canvas-based) */}
      {typeof document !== "undefined" &&
        testingConfetti &&
        createPortal(
          <ConfettiCanvasPreview onClose={() => setTestingConfetti(false)} />,
          document.body,
        )}

      {state.error && (
        <div className="settings-alert-error" role="alert">
          <AlertCircle size={18} />
          <span>{state.error}</span>
        </div>
      )}

      {state.success && (
        <div className="settings-alert-success" role="status">
          <CheckCircle2 size={18} />
          <span>{state.success}</span>
        </div>
      )}

      <div className="form-actions settings-form-actions">
        <button
          className="button button-primary settings-submit-btn"
          disabled={pending}
          type="submit"
        >
          {pending ? (
            <>
              <Loader2 className="spin" size={15} /> Menyimpan...
            </>
          ) : (
            "Simpan Pengaturan Animasi"
          )}
        </button>
      </div>
    </form>
  );
}
