"use client";

import { useEffect, useRef } from "react";
import { playFireworkBurstSound } from "./sound-effects";

type Props = {
  burstId: number;
  tier?: number | null;
  soundEnabled?: boolean;
};

type ConfettiParticle = {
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
  shape: "rect" | "circle";
  opacity: number;
};

type RocketParticle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  color: string;
  exploded: boolean;
  trail: { x: number; y: number; alpha: number }[];
};

type BurstSpark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  alpha: number;
  decay: number;
  size: number;
  sparkle: boolean;
};

const CONFETTI_COLORS = [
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

const FIREWORK_PALETTES: Record<number, string[]> = {
  1: [
    "#ffd700", // Bright gold
    "#ffffff", // Diamond white
    "#00e5ff", // Electric cyan
    "#ff2a6d", // Neon crimson
    "#d946ef", // Royal magenta
    "#ff9100", // Vivid amber
  ],
  2: [
    "#10b981", // Emerald
    "#38bdf8", // Sky blue
    "#fbbf24", // Gold
    "#ec4899", // Rose pink
    "#a855f7", // Vivid purple
  ],
  3: [
    "#f97316", // Tangerine
    "#eab308", // Sun gold
    "#06b6d4", // Bright teal
    "#8b5cf6", // Violet
  ],
};

export function PresentationCelebrationCanvas({
  burstId,
  tier,
  soundEnabled = true,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (burstId <= 0) return;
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

    // 1. INIT CONFETTI PARTICLES
    const confettiParticles: ConfettiParticle[] = Array.from(
      { length: 260 },
      () => ({
        x: Math.random() * width,
        y: -30 - Math.random() * (height * 0.7),
        vx: (Math.random() - 0.5) * 4.2,
        vy: 2.5 + Math.random() * 5.5,
        size: 7 + Math.random() * 9,
        color:
          CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 0.24,
        wobble: Math.random() * Math.PI * 2,
        wobbleSpeed: 0.05 + Math.random() * 0.1,
        shape: Math.random() > 0.35 ? "rect" : "circle",
        opacity: 1,
      }),
    );

    // 2. INIT FIREWORKS FOR TIER 1 - 3
    const hasFireworks = typeof tier === "number" && tier >= 1 && tier <= 3;
    const rockets: RocketParticle[] = [];
    const burstSparks: BurstSpark[] = [];

    // Setup rocket launch schedule based on tier
    // Tier 1 (Grand Prize): 14 salvos across 7s
    // Tier 2 (Hadiah Utama): 8 salvos across 5.5s
    // Tier 3 (Hadiah Madya): 4 salvos across 4.2s
    const fireworkColors = FIREWORK_PALETTES[tier ?? 3] ?? FIREWORK_PALETTES[3];
    const rocketLaunchTimings: { time: number; xPercent: number }[] = [];

    if (hasFireworks) {
      if (tier === 1) {
        // Grand prize: epic crescendo
        rocketLaunchTimings.push(
          { time: 100, xPercent: 0.25 },
          { time: 300, xPercent: 0.75 },
          { time: 900, xPercent: 0.5 },
          { time: 1500, xPercent: 0.2 },
          { time: 1800, xPercent: 0.8 },
          { time: 2400, xPercent: 0.35 },
          { time: 2700, xPercent: 0.65 },
          { time: 3400, xPercent: 0.15 },
          { time: 3600, xPercent: 0.85 },
          { time: 4200, xPercent: 0.3 },
          { time: 4500, xPercent: 0.7 },
          { time: 5100, xPercent: 0.5 },
          { time: 5400, xPercent: 0.25 },
          { time: 5700, xPercent: 0.75 },
        );
      } else if (tier === 2) {
        // Tier 2: double-burst waves
        rocketLaunchTimings.push(
          { time: 150, xPercent: 0.28 },
          { time: 400, xPercent: 0.72 },
          { time: 1200, xPercent: 0.45 },
          { time: 1900, xPercent: 0.2 },
          { time: 2300, xPercent: 0.8 },
          { time: 3200, xPercent: 0.35 },
          { time: 3500, xPercent: 0.65 },
          { time: 4400, xPercent: 0.5 },
        );
      } else {
        // Tier 3: celebratory accent bursts
        rocketLaunchTimings.push(
          { time: 200, xPercent: 0.3 },
          { time: 700, xPercent: 0.7 },
          { time: 1800, xPercent: 0.4 },
          { time: 2600, xPercent: 0.6 },
        );
      }
    }

    const launchedRocketIndices = new Set<number>();
    const startTime = performance.now();
    const duration = tier === 1 ? 8200 : tier === 2 ? 7000 : 5800;

    const explodeRocket = (rocket: RocketParticle) => {
      rocket.exploded = true;
      if (soundEnabled) {
        playFireworkBurstSound();
      }

      // Spawn burst particles
      const sparkCount = tier === 1 ? 90 : tier === 2 ? 65 : 45;
      const primaryColor = rocket.color;

      for (let i = 0; i < sparkCount; i++) {
        const angle =
          (i / sparkCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
        const speed = 2.2 + Math.random() * (tier === 1 ? 6.5 : 5.0);
        const color =
          Math.random() > 0.3
            ? primaryColor
            : fireworkColors[
                Math.floor(Math.random() * fireworkColors.length)
              ];

        burstSparks.push({
          x: rocket.x,
          y: rocket.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color,
          alpha: 1,
          decay: 0.012 + Math.random() * 0.018,
          size: 2.2 + Math.random() * 2.8,
          sparkle: tier === 1 && Math.random() > 0.4,
        });
      }
    };

    const render = (now: number) => {
      const elapsed = now - startTime;
      ctx.clearRect(0, 0, width, height);

      // --- A. LAUNCH SCHEDULED ROCKETS ---
      if (hasFireworks) {
        rocketLaunchTimings.forEach((entry, idx) => {
          if (elapsed >= entry.time && !launchedRocketIndices.has(idx)) {
            launchedRocketIndices.add(idx);
            const chosenColor =
              fireworkColors[Math.floor(Math.random() * fireworkColors.length)];
            const targetY = height * (0.12 + Math.random() * 0.32);
            const speed = 13 + Math.random() * 3.5;

            rockets.push({
              x: width * entry.xPercent + (Math.random() - 0.5) * 40,
              y: height + 10,
              vx: (Math.random() - 0.5) * 1.6,
              vy: -speed,
              targetY,
              color: chosenColor,
              exploded: false,
              trail: [],
            });
          }
        });

        // --- B. UPDATE & DRAW ROCKETS ---
        for (let i = rockets.length - 1; i >= 0; i--) {
          const r = rockets[i];
          if (r.exploded) {
            rockets.splice(i, 1);
            continue;
          }

          // Trail
          r.trail.push({ x: r.x, y: r.y, alpha: 0.85 });
          if (r.trail.length > 7) r.trail.shift();

          r.x += r.vx;
          r.y += r.vy;
          r.vy += 0.08; // slight drag

          // Check for explosion
          if (r.y <= r.targetY || r.vy >= -1) {
            explodeRocket(r);
            rockets.splice(i, 1);
            continue;
          }

          // Draw rocket & trail
          ctx.save();
          r.trail.forEach((point, pIdx) => {
            ctx.beginPath();
            ctx.arc(point.x, point.y, 2.2, 0, Math.PI * 2);
            ctx.fillStyle = r.color;
            ctx.globalAlpha = (pIdx / r.trail.length) * 0.7;
            ctx.fill();
          });

          ctx.beginPath();
          ctx.arc(r.x, r.y, 3.5, 0, Math.PI * 2);
          ctx.fillStyle = "#ffffff";
          ctx.globalAlpha = 1;
          ctx.shadowBlur = 10;
          ctx.shadowColor = r.color;
          ctx.fill();
          ctx.restore();
        }

        // --- C. UPDATE & DRAW FIREWORK BURSTS ---
        for (let i = burstSparks.length - 1; i >= 0; i--) {
          const s = burstSparks[i];
          s.x += s.vx;
          s.y += s.vy;
          s.vx *= 0.97;
          s.vy *= 0.97;
          s.vy += 0.11; // Gravity
          s.alpha -= s.decay;

          if (s.alpha <= 0) {
            burstSparks.splice(i, 1);
            continue;
          }

          ctx.save();
          ctx.globalAlpha = Math.max(0, s.alpha);
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
          ctx.fillStyle = s.color;
          ctx.shadowBlur = s.sparkle ? 12 : 6;
          ctx.shadowColor = s.color;
          ctx.fill();

          if (s.sparkle && Math.random() > 0.5) {
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.size * 1.5, 0, Math.PI * 2);
            ctx.fillStyle = "#ffffff";
            ctx.globalAlpha = s.alpha * 0.8;
            ctx.fill();
          }
          ctx.restore();
        }
      }

      // --- D. UPDATE & DRAW CONFETTI ---
      confettiParticles.forEach((p) => {
        p.x += p.vx + Math.sin(p.wobble) * 2;
        p.y += p.vy;
        p.vx *= 0.985;
        p.vy += 0.32;
        p.rotation += p.rotationSpeed;
        p.wobble += p.wobbleSpeed;

        if (elapsed > 4000) {
          p.opacity = Math.max(0, 1 - (elapsed - 4000) / (duration - 4000));
        }

        ctx.save();
        ctx.globalAlpha = p.opacity;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;

        if (p.shape === "rect") {
          ctx.fillRect(-p.size / 2, -p.size, p.size, p.size * 1.8);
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
        ctx.clearRect(0, 0, width, height);
      }
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", handleResize);
    };
  }, [burstId, tier, soundEnabled]);

  return (
    <canvas
      aria-hidden="true"
      ref={canvasRef}
      style={{
        position: "fixed",
        inset: 0,
        width: "100vw",
        height: "100vh",
        pointerEvents: "none",
        zIndex: 9999,
      }}
    />
  );
}
