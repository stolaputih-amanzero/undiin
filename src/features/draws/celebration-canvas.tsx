"use client";

import { useEffect, useRef } from "react";
import { playFireworkBurstSound } from "./sound-effects";

type Props = {
  burstId: number;
  tier?: number | null;
  soundEnabled?: boolean;
  isRolling?: boolean;
};

interface FoilPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  rotation: number;
  rotSpeed: number;
  tilt: number;
  tiltSpeed: number;
  swayFreq: number;
  swayPhase: number;
  life: number;
  maxLife: number;
}

interface FireworkRocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  color: string;
  secondaryColor: string;
  pattern: "chrysanthemum" | "willow" | "ring";
  trail: Array<{ x: number; y: number }>;
  exploded: boolean;
}

interface FireworkSpark {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  color: string;
  alpha: number;
  decay: number;
  gravity: number;
  drag: number;
  size: number;
  flicker: boolean;
}

interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  lineWidth: number;
  alpha: number;
  color: string;
}

interface AmbientMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  gold: boolean;
}

const FOIL_COLORS = [
  "#fbbf24", // Imperial Gold
  "#fef08a", // Champagne Highlight
  "#f59e0b", // Amber Gold
  "#ffffff", // Pure Silver/White
  "#818cf8", // Royal Indigo
  "#34d399", // Emerald Prestige
  "#fb7185", // Rose Gold
];

const FIREWORK_PALETTES: Array<[string, string]> = [
  ["#fbbf24", "#fef08a"], // Gold & Champagne
  ["#f43f5e", "#fda4af"], // Crimson & Rose
  ["#38bdf8", "#bae6fd"], // Sapphire & Ice
  ["#a855f7", "#e9d5ff"], // Royal Violet
  ["#34d399", "#a7f3d0"], // Emerald Spark
  ["#fb923c", "#fde68a"], // Solar Amber
];

export function PresentationCelebrationCanvas({
  burstId,
  tier,
  soundEnabled = true,
  isRolling = false,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isRollingRef = useRef(isRolling);
  const soundEnabledRef = useRef(soundEnabled);
  const tierRef = useRef(tier);

  useEffect(() => {
    isRollingRef.current = isRolling;
  }, [isRolling]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    tierRef.current = tier;
  }, [tier]);

  // Persistent FX state refs so burst triggers seamlessly layer over ambient dust
  const fxRef = useRef<{
    foils: FoilPiece[];
    rockets: FireworkRocket[];
    sparks: FireworkSpark[];
    shockwaves: ShockwaveRing[];
    motes: AmbientMote[];
    godRayAlpha: number;
    godRayAngle: number;
    pendingSalvos: number[];
    width: number;
    height: number;
  }>({
    foils: [],
    rockets: [],
    sparks: [],
    shockwaves: [],
    motes: [],
    godRayAlpha: 0,
    godRayAngle: 0,
    pendingSalvos: [],
    width: 1280,
    height: 720,
  });

  // Main persistent render loop (60fps, DPR capped at 2)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const fx = fxRef.current;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      fx.width = w;
      fx.height = h;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Seed ambient gold dust motes if empty
      if (fx.motes.length === 0) {
        const count = 42;
        for (let i = 0; i < count; i++) {
          fx.motes.push({
            x: Math.random() * w,
            y: Math.random() * h,
            vx: (Math.random() - 0.5) * 0.35,
            vy: -0.18 - Math.random() * 0.45,
            size: 1.2 + Math.random() * 2.6,
            alpha: 0.14 + Math.random() * 0.34,
            phase: Math.random() * Math.PI * 2,
            gold: Math.random() > 0.25,
          });
        }
      }
    };

    resize();
    window.addEventListener("resize", resize);

    let rafId = 0;
    let lastTime = performance.now();

    const explodeRocket = (rocket: FireworkRocket) => {
      const currentTier = tierRef.current;
      const baseCount =
        currentTier === 1 ? 92 : currentTier === 2 ? 68 : 48;

      // Stereo pan matched to horizontal rocket screen coordinate
      if (soundEnabledRef.current) {
        const pan = (rocket.x / Math.max(1, fx.width)) * 1.6 - 0.8;
        playFireworkBurstSound(pan);
      }

      // Additive micro-shockwave at detonation center
      fx.shockwaves.push({
        x: rocket.x,
        y: rocket.y,
        radius: 6,
        maxRadius: currentTier === 1 ? 150 : 110,
        lineWidth: 2.5,
        alpha: 0.72,
        color: rocket.color,
      });

      if (rocket.pattern === "ring") {
        const ringCount = Math.floor(baseCount * 0.75);
        const speed = 5.4 + Math.random() * 1.8;
        for (let i = 0; i < ringCount; i++) {
          const angle = (i / ringCount) * Math.PI * 2;
          fx.sparks.push({
            x: rocket.x,
            y: rocket.y,
            prevX: rocket.x,
            prevY: rocket.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            color: i % 2 === 0 ? rocket.color : rocket.secondaryColor,
            alpha: 1,
            decay: 0.012 + Math.random() * 0.008,
            gravity: 0.055,
            drag: 0.965,
            size: 2.2 + Math.random() * 1.2,
            flicker: true,
          });
        }
        return;
      }

      const isWillow = rocket.pattern === "willow";
      for (let i = 0; i < baseCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = isWillow
          ? 2.0 + Math.random() * 5.2
          : 2.4 + Math.random() * 6.8;
        fx.sparks.push({
          x: rocket.x,
          y: rocket.y,
          prevX: rocket.x,
          prevY: rocket.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color:
            isWillow
              ? i % 3 === 0
                ? "#fef08a"
                : "#fbbf24"
              : i % 3 === 0
                ? rocket.secondaryColor
                : rocket.color,
          alpha: 1,
          decay: isWillow
            ? 0.0075 + Math.random() * 0.005
            : 0.011 + Math.random() * 0.009,
          gravity: isWillow ? 0.11 : 0.068,
          drag: isWillow ? 0.975 : 0.962,
          size: isWillow ? 2.1 : 2.2 + Math.random() * 1.4,
          flicker: Math.random() > 0.35,
        });
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(2, (now - lastTime) / 16.667);
      lastTime = now;

      const w = fx.width;
      const h = fx.height;
      const rolling = isRollingRef.current;

      ctx.clearRect(0, 0, w, h);

      // 1. Ambient floating bokeh dust motes (accelerates & energizes while rolling)
      const centerX = w * 0.5;
      const centerY = h * 0.48;
      for (let i = 0; i < fx.motes.length; i++) {
        const m = fx.motes[i];
        m.phase += 0.025 * dt;

        if (rolling) {
          // Gently spiral/pull energy motes toward the center reel
          const dx = centerX - m.x;
          const dy = centerY - m.y;
          const dist = Math.hypot(dx, dy) || 1;
          m.x += (m.vx * 2.2 + (dx / dist) * 1.1) * dt;
          m.y += (m.vy * 2.4 + (dy / dist) * 0.9) * dt;
          if (dist < 48) {
            // Respawn near edges so energy continuously streams in
            const edge = Math.random();
            m.x = edge < 0.5 ? Math.random() * w : edge < 0.75 ? 0 : w;
            m.y = edge < 0.5 ? h + 10 : Math.random() * h;
          }
        } else {
          m.x += (m.vx + Math.sin(m.phase) * 0.18) * dt;
          m.y += m.vy * dt;
        }

        if (m.y < -15) {
          m.y = h + 15;
          m.x = Math.random() * w;
        }
        if (m.x < -15) m.x = w + 15;
        if (m.x > w + 15) m.x = -15;

        const twinkle = 0.65 + 0.35 * Math.sin(m.phase * 1.7);
        const alpha = m.alpha * twinkle * (rolling ? 1.55 : 0.9);
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size * (rolling ? 1.15 : 1), 0, Math.PI * 2);
        ctx.fillStyle = m.gold
          ? `rgba(251, 191, 36, ${Math.min(0.85, alpha)})`
          : `rgba(165, 180, 252, ${Math.min(0.8, alpha)})`;
        ctx.fill();
      }

      // 2. Additive Lighting Layer: Volumetric God-Rays, Shockwaves, Rockets & Firework Sparks
      ctx.save();
      ctx.globalCompositeOperation = "lighter";

      // 2a. Rotating Volumetric God-Rays behind reveal
      if (fx.godRayAlpha > 0.004) {
        fx.godRayAngle += 0.0045 * dt;
        fx.godRayAlpha *= Math.pow(0.985, dt);

        const rayCount = 12;
        const maxLen = Math.hypot(w, h) * 0.75;
        ctx.save();
        ctx.translate(centerX, centerY);
        ctx.rotate(fx.godRayAngle);

        for (let r = 0; r < rayCount; r++) {
          const angle = (r / rayCount) * Math.PI * 2;
          const spread = 0.11;
          const grad = ctx.createRadialGradient(0, 0, 10, 0, 0, maxLen);
          grad.addColorStop(0, `rgba(254, 240, 138, ${fx.godRayAlpha * 0.36})`);
          grad.addColorStop(0.38, `rgba(251, 191, 36, ${fx.godRayAlpha * 0.14})`);
          grad.addColorStop(1, "rgba(251, 191, 36, 0)");

          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, maxLen, angle - spread, angle + spread);
          ctx.closePath();
          ctx.fillStyle = grad;
          ctx.fill();
        }
        ctx.restore();
      }

      // 2b. Expanding Golden Shockwave Rings
      for (let i = fx.shockwaves.length - 1; i >= 0; i--) {
        const ring = fx.shockwaves[i];
        ring.radius += (ring.maxRadius - ring.radius) * 0.095 * dt + 2.2 * dt;
        ring.alpha *= Math.pow(0.92, dt);
        ring.lineWidth = Math.max(0.5, ring.lineWidth * Math.pow(0.97, dt));

        if (ring.alpha < 0.015 || ring.radius >= ring.maxRadius) {
          fx.shockwaves.splice(i, 1);
          continue;
        }

        ctx.beginPath();
        ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
        ctx.strokeStyle = ring.color;
        ctx.globalAlpha = ring.alpha;
        ctx.lineWidth = ring.lineWidth;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // 2c. Firework Rockets
      for (let i = fx.rockets.length - 1; i >= 0; i--) {
        const r = fx.rockets[i];
        r.trail.push({ x: r.x, y: r.y });
        if (r.trail.length > 10) r.trail.shift();

        r.x += r.vx * dt;
        r.y += r.vy * dt;
        r.vy += 0.14 * dt;

        // Draw glowing comet tail
        if (r.trail.length > 1) {
          ctx.beginPath();
          ctx.moveTo(r.trail[0].x, r.trail[0].y);
          for (let t = 1; t < r.trail.length; t++) {
            ctx.lineTo(r.trail[t].x, r.trail[t].y);
          }
          ctx.strokeStyle = r.secondaryColor;
          ctx.lineWidth = 2.4;
          ctx.globalAlpha = 0.7;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(r.x, r.y, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.globalAlpha = 1;
        ctx.fill();

        if (r.y <= r.targetY || r.vy >= -0.8) {
          r.exploded = true;
          explodeRocket(r);
          fx.rockets.splice(i, 1);
        }
      }

      // 2d. Firework Sparks with motion-blur ember streaks
      for (let i = fx.sparks.length - 1; i >= 0; i--) {
        const s = fx.sparks[i];
        s.prevX = s.x;
        s.prevY = s.y;
        s.vx *= Math.pow(s.drag, dt);
        s.vy *= Math.pow(s.drag, dt);
        s.vy += s.gravity * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.alpha -= s.decay * dt;

        if (s.alpha <= 0.01) {
          fx.sparks.splice(i, 1);
          continue;
        }

        const flickerAlpha =
          s.flicker && Math.random() > 0.72 ? s.alpha * 0.35 : s.alpha;
        ctx.beginPath();
        ctx.moveTo(s.prevX, s.prevY);
        ctx.lineTo(s.x, s.y);
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.size;
        ctx.lineCap = "round";
        ctx.globalAlpha = flickerAlpha;
        ctx.stroke();
      }

      ctx.restore();

      // 3. 3D Metallic Foil Confetti (with specular glint flashes)
      for (let i = fx.foils.length - 1; i >= 0; i--) {
        const f = fx.foils[i];
        f.life += dt;
        f.vx *= Math.pow(0.987, dt);
        f.vy = Math.min(f.vy + 0.155 * dt, 6.2);
        f.x += (f.vx + Math.sin(f.life * f.swayFreq + f.swayPhase) * 0.9) * dt;
        f.y += f.vy * dt;
        f.rotation += f.rotSpeed * dt;
        f.tilt += f.tiltSpeed * dt;

        if (f.y > h + 40 || f.life > f.maxLife) {
          fx.foils.splice(i, 1);
          continue;
        }

        const fadeOut =
          f.life > f.maxLife * 0.78
            ? Math.max(0, 1 - (f.life - f.maxLife * 0.78) / (f.maxLife * 0.22))
            : 1;
        const flipScale = Math.cos(f.tilt);
        const specular = Math.abs(flipScale) > 0.91;

        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rotation);
        ctx.scale(1, Math.max(0.16, Math.abs(flipScale)));
        ctx.globalAlpha = fadeOut * 0.95;
        ctx.fillStyle = specular ? "#ffffff" : f.color;
        ctx.fillRect(-f.w * 0.5, -f.h * 0.5, f.w, f.h);
        ctx.restore();
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  // Trigger dramatic burst sequence whenever burstId increments
  useEffect(() => {
    if (burstId <= 0) return;
    const fx = fxRef.current;

    // Clear any leftover scheduled salvos from a previous burst
    fx.pendingSalvos.forEach((id) => window.clearTimeout(id));
    fx.pendingSalvos = [];

    const w = fx.width;
    const h = fx.height;
    const currentTier = tierRef.current;
    const isTier1 = currentTier === 1;
    const isTier2 = currentTier === 2;
    const hasFireworks =
      typeof currentTier === "number" && currentTier >= 1 && currentTier <= 3;

    // 1. Ignite Volumetric God-Rays & Twin Golden Shockwave Rings
    fx.godRayAlpha = isTier1 ? 0.95 : isTier2 ? 0.78 : 0.55;
    fx.shockwaves.push({
      x: w * 0.5,
      y: h * 0.48,
      radius: 20,
      maxRadius: Math.hypot(w, h) * 0.58,
      lineWidth: 6.5,
      alpha: 0.9,
      color: "#fef08a",
    });

    const ring2Timer = window.setTimeout(() => {
      fx.shockwaves.push({
        x: fx.width * 0.5,
        y: fx.height * 0.48,
        radius: 14,
        maxRadius: Math.hypot(fx.width, fx.height) * 0.44,
        lineWidth: 3.5,
        alpha: 0.75,
        color: "#fbbf24",
      });
    }, 150);
    fx.pendingSalvos.push(ring2Timer);

    // 2. Twin Stage Foil Confetti Cannons (Bottom-Left & Bottom-Right + Top Rain)
    const spawnCannonWave = (count: number) => {
      for (let i = 0; i < count; i++) {
        const fromLeft = i % 2 === 0;
        const originX = fromLeft ? -10 : fx.width + 10;
        const originY = fx.height * (0.72 + Math.random() * 0.24);
        const angle = fromLeft
          ? -Math.PI * (0.24 + Math.random() * 0.22)
          : -Math.PI * (0.54 + Math.random() * 0.22);
        const power = 11 + Math.random() * 14;

        fx.foils.push({
          x: originX,
          y: originY,
          vx: Math.cos(angle) * power,
          vy: Math.sin(angle) * power,
          w: 7 + Math.random() * 7,
          h: 12 + Math.random() * 10,
          color: FOIL_COLORS[Math.floor(Math.random() * FOIL_COLORS.length)],
          rotation: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 0.22,
          tilt: Math.random() * Math.PI * 2,
          tiltSpeed: 0.08 + Math.random() * 0.14,
          swayFreq: 0.04 + Math.random() * 0.05,
          swayPhase: Math.random() * Math.PI * 2,
          life: 0,
          maxLife: 240 + Math.random() * 130,
        });
      }
    };

    spawnCannonWave(isTier1 ? 150 : isTier2 ? 120 : 90);
    // Second celebration cannon wave for Tier 1-2
    if (isTier1 || isTier2) {
      const wave2 = window.setTimeout(() => {
        spawnCannonWave(isTier1 ? 110 : 75);
      }, 900);
      fx.pendingSalvos.push(wave2);
    }

    // 3. Multi-Stage Broadcast Fireworks (Tier 1, 2, 3)
    if (hasFireworks) {
      const salvoCount = isTier1 ? 14 : isTier2 ? 8 : 4;
      const patterns: Array<FireworkRocket["pattern"]> = [
        "chrysanthemum",
        "willow",
        "ring",
      ];

      for (let s = 0; s < salvoCount; s++) {
        const delay = s * (isTier1 ? 360 : isTier2 ? 440 : 520) + Math.random() * 160;
        const timerId = window.setTimeout(() => {
          const [primary, secondary] =
            FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)];
          const launchX = fx.width * (0.12 + Math.random() * 0.76);
          const targetY = fx.height * (0.14 + Math.random() * 0.34);
          fx.rockets.push({
            x: launchX,
            y: fx.height + 12,
            vx: (Math.random() - 0.5) * 2.2,
            vy: -(11.5 + Math.random() * 4.5),
            targetY,
            color: primary,
            secondaryColor: secondary,
            pattern: patterns[s % patterns.length],
            trail: [],
            exploded: false,
          });
        }, delay);
        fx.pendingSalvos.push(timerId);
      }
    }

    return () => {
      fx.pendingSalvos.forEach((id) => window.clearTimeout(id));
      fx.pendingSalvos = [];
    };
  }, [burstId]);

  return (
    <canvas
      aria-hidden="true"
      className="presentation-celebration-canvas"
      ref={canvasRef}
      style={{
        position: "fixed",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: 4,
      }}
    />
  );
}
