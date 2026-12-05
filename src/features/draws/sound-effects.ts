/**
 * High-Adrenaline Broadcast Gala Web Audio Engine for UNDiin Big Screen.
 *
 * Features:
 * - Master DynamicsCompressor bus (punchy, broadcast-leveled, zero clipping)
 * - Procedural Stereo Concert Hall Convolution Reverb (warm arena acoustics)
 * - Live Adrenaline Tension Bed:
 *     * Stereo Snare Drum Roll Crescendo (accelerates & swells to blazing 32nd-note climax)
 *     * Wheel-of-Fortune Mechanical Peg Ticks (fast spin -> dramatic deceleration in final suspense)
 *     * Driving Stadium Kick/Tom Pulse (doubles tempo as digits lock)
 *     * Aggressive Final Pitch Riser + Dramatic Silence Breath right before reveal BOOM!
 * - Precision Vault-Lock Digit Stop (heavy mechanical slam + ascending heroic chime scale)
 * - Arena Victory Fanfare (sub-bass cannon + punchy brass stabs + full orchestra chord + harp glissando + crowd cheer)
 * - Stereo-Panned Multi-Stage Firework Detonations with sparkling crackle tails
 */

let sharedAudioCtx: AudioContext | null = null;

interface MasterBus {
  ctx: AudioContext;
  dry: GainNode;
  wet: GainNode;
  compressor: DynamicsCompressorNode;
}

let cachedBus: MasterBus | null = null;
let cachedNoiseBuffer: AudioBuffer | null = null;
const preloadedAudioUrls = new Set<string>();
let activeFanfareAudio: HTMLAudioElement | null = null;

/**
 * Preloads custom studio MP3/WAV/OGG stage audio tracks into browser cache
 * so playback triggers with zero network lag during live draws.
 */
export function preloadStageAudio(urls: Array<string | null | undefined>): void {
  if (typeof window === "undefined") return;
  for (const url of urls) {
    if (!url || preloadedAudioUrls.has(url)) continue;
    try {
      const audio = new Audio();
      audio.preload = "auto";
      audio.src = url;
      audio.load();
      preloadedAudioUrls.add(url);
    } catch {
      // Ignore preload errors
    }
  }
}

export function stopActiveFanfare(): void {
  if (activeFanfareAudio) {
    try {
      activeFanfareAudio.pause();
      activeFanfareAudio.currentTime = 0;
    } catch {
      // Ignore
    }
    activeFanfareAudio = null;
  }
}

export function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;

  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;

  if (!AudioContextClass) return null;

  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioContextClass();
  }

  if (sharedAudioCtx.state === "suspended") {
    sharedAudioCtx.resume().catch(() => {
      // Browser autoplay policy may require a user gesture first
    });
  }

  return sharedAudioCtx;
}

function createConcertHallIR(ctx: AudioContext, duration = 2.1): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * duration);
  const impulse = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env =
        i < sampleRate * 0.012
          ? (i / (sampleRate * 0.012)) * 0.35
          : Math.pow(1 - t, 2.8);
      const white = Math.random() * 2 - 1;
      const damp = 0.28 + 0.52 * (1 - t);
      lp = lp + damp * (white - lp);
      data[i] = lp * env * 0.62;
    }
  }
  return impulse;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return cachedNoiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 2.5);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.2;
    }
  }
  cachedNoiseBuffer = buffer;
  return buffer;
}

function getMasterBus(ctx: AudioContext): MasterBus {
  if (cachedBus && cachedBus.ctx === ctx) {
    return cachedBus;
  }

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-12, ctx.currentTime);
  compressor.knee.setValueAtTime(14, ctx.currentTime);
  compressor.ratio.setValueAtTime(4.5, ctx.currentTime);
  compressor.attack.setValueAtTime(0.003, ctx.currentTime);
  compressor.release.setValueAtTime(0.16, ctx.currentTime);

  const masterOut = ctx.createGain();
  masterOut.gain.setValueAtTime(0.95, ctx.currentTime);

  const dry = ctx.createGain();
  dry.gain.setValueAtTime(1.0, ctx.currentTime);
  dry.connect(compressor);

  const convolver = ctx.createConvolver();
  convolver.buffer = createConcertHallIR(ctx, 2.1);

  const wet = ctx.createGain();
  wet.gain.setValueAtTime(0.38, ctx.currentTime);
  wet.connect(convolver);
  convolver.connect(compressor);

  compressor.connect(masterOut);
  masterOut.connect(ctx.destination);

  cachedBus = { ctx, dry, wet, compressor };
  return cachedBus;
}

function createStereoPanner(
  ctx: AudioContext,
  pan: number,
): StereoPannerNode | GainNode {
  if (typeof ctx.createStereoPanner === "function") {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(
      Math.max(-0.9, Math.min(0.9, pan)),
      ctx.currentTime,
    );
    return panner;
  }
  return ctx.createGain();
}

export interface RollingTensionController {
  escalate: (stepIndex: number, totalDigits: number) => void;
  finalSuspense: () => void;
  stop: () => void;
}

/**
 * High-adrenaline rolling tension engine:
 * - Alternating L/R Snare Drum Roll Crescendo (tightens & swells to blazing climax)
 * - Fast Wheel-of-Fortune Mechanical Peg Ticks (decelerates dramatically in finalSuspense)
 * - Driving Stadium Kick/Tom Pulse (accelerates as digits lock)
 * - Aggressive Pitch Riser + Dramatic Silence Cut right before final reveal BOOM!
 */
export function startRollingTensionSound(
  tier?: number | null,
  customUrl?: string | null,
): RollingTensionController {
  const noop: RollingTensionController = {
    escalate: () => {},
    finalSuspense: () => {},
    stop: () => {},
  };

  // Hybrid Studio Audio Mode: play custom uploaded MP3/WAV/OGG track if configured
  if (typeof window !== "undefined" && customUrl) {
    try {
      const audio = new Audio(customUrl);
      audio.loop = true;
      audio.volume = 0.78;
      audio.playbackRate = 1.0;

      let stopped = false;
      let fadeTimer: number | undefined;
      let fallbackController: RollingTensionController | null = null;

      audio.play().catch(() => {
        if (!stopped) {
          fallbackController = startRollingTensionSound(tier, null);
        }
      });

      return {
        escalate: (stepIndex: number, totalDigits: number) => {
          if (fallbackController) {
            fallbackController.escalate(stepIndex, totalDigits);
            return;
          }
          if (stopped) return;
          const ratio =
            totalDigits > 1 ? Math.min(1, (stepIndex + 1) / totalDigits) : 1;
          audio.volume = Math.min(1, 0.78 + ratio * 0.22);
        },
        finalSuspense: () => {
          if (fallbackController) {
            fallbackController.finalSuspense();
            return;
          }
          if (stopped) return;
          audio.volume = 1.0;
          try {
            audio.playbackRate = 1.06;
          } catch {
            // Some browsers restrict playbackRate
          }
        },
        stop: () => {
          if (stopped) return;
          stopped = true;
          if (fallbackController) {
            fallbackController.stop();
            fallbackController = null;
          }
          if (fadeTimer !== undefined) window.clearInterval(fadeTimer);
          // Quick 140ms smooth fade-out before pausing
          const step = () => {
            if (audio.volume > 0.12) {
              audio.volume = Math.max(0, audio.volume - 0.22);
            } else {
              if (fadeTimer !== undefined) window.clearInterval(fadeTimer);
              audio.pause();
              audio.currentTime = 0;
            }
          };
          fadeTimer = window.setInterval(step, 30);
        },
      };
    } catch {
      // Fall through to built-in synthesizer
    }
  }

  try {
    const ctx = getAudioContext();
    if (!ctx) return noop;
    const bus = getMasterBus(ctx);
    const now = ctx.currentTime;
    const isGrand = tier === 1 || tier === 2;

    const bedMaster = ctx.createGain();
    bedMaster.gain.setValueAtTime(0.0001, now);
    bedMaster.gain.linearRampToValueAtTime(isGrand ? 0.65 : 0.56, now + 0.18);
    bedMaster.connect(bus.dry);

    const bedWet = ctx.createGain();
    bedWet.gain.setValueAtTime(0.32, now);
    bedMaster.connect(bedWet);
    bedWet.connect(bus.wet);

    // Subtle rising synth tension pad underneath the drums
    const padA = ctx.createOscillator();
    const padB = ctx.createOscillator();
    padA.type = "sawtooth";
    padB.type = "sawtooth";
    const basePadFreq = isGrand ? 98 : 110;
    padA.frequency.setValueAtTime(basePadFreq, now);
    padB.frequency.setValueAtTime(basePadFreq * 1.007, now);

    const padFilter = ctx.createBiquadFilter();
    padFilter.type = "lowpass";
    padFilter.frequency.setValueAtTime(320, now);
    padFilter.Q.setValueAtTime(3.6, now);

    const padGain = ctx.createGain();
    padGain.gain.setValueAtTime(0.12, now);

    padA.connect(padFilter);
    padB.connect(padFilter);
    padFilter.connect(padGain);
    padGain.connect(bedMaster);

    padA.start(now);
    padB.start(now);

    let stopped = false;
    let inFinalSuspense = false;
    let snareIntervalMs = 112;
    let snareVolume = 0.22;
    let snareHand = 1;
    let snareCount = 0;

    let tickIntervalMs = 70;
    let kickIntervalMs = isGrand ? 430 : 460;
    let kickVolume = 0.34;

    let snareTimer: number | undefined;
    let tickTimer: number | undefined;
    let kickTimer: number | undefined;
    let silenceTimer: number | undefined;
    const activeExtraNodes: AudioScheduledSourceNode[] = [];

    // 1. Live Snare Drum Roll loop (alternating L/R sticks + snare wire crack)
    const triggerSnare = () => {
      if (stopped) return;
      const t = ctx.currentTime;
      snareHand *= -1;
      snareCount += 1;

      const accent = snareCount % 4 === 0 ? 1.25 : 0.88 + Math.random() * 0.18;
      const vol = snareVolume * accent;

      const panner = createStereoPanner(ctx, snareHand * 0.22);
      panner.connect(bedMaster);

      // Snare wire burst
      const wireSrc = ctx.createBufferSource();
      wireSrc.buffer = getNoiseBuffer(ctx);
      const wireFilter = ctx.createBiquadFilter();
      wireFilter.type = "bandpass";
      wireFilter.frequency.setValueAtTime(2400 + Math.random() * 600, t);
      wireFilter.Q.setValueAtTime(1.1, t);

      const wireGain = ctx.createGain();
      wireGain.gain.setValueAtTime(0.0001, t);
      wireGain.gain.linearRampToValueAtTime(vol, t + 0.003);
      wireGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.068);

      wireSrc.connect(wireFilter);
      wireFilter.connect(wireGain);
      wireGain.connect(panner);
      wireSrc.start(t, Math.random() * 1.2, 0.08);

      // Snare drum shell body
      const bodyOsc = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      bodyOsc.type = "triangle";
      bodyOsc.frequency.setValueAtTime(195 + Math.random() * 16, t);
      bodyOsc.frequency.exponentialRampToValueAtTime(118, t + 0.045);

      bodyGain.gain.setValueAtTime(vol * 0.55, t);
      bodyGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.055);

      bodyOsc.connect(bodyGain);
      bodyGain.connect(panner);
      bodyOsc.start(t);
      bodyOsc.stop(t + 0.065);

      // Gently build crescendo even within a step
      if (inFinalSuspense) {
        snareIntervalMs = Math.max(38, snareIntervalMs * 0.95);
        snareVolume = Math.min(0.62, snareVolume * 1.045);
      }

      snareTimer = window.setTimeout(triggerSnare, snareIntervalMs);
    };

    // 2. Wheel-of-Fortune Mechanical Peg Ticks (fast -> slows down dramatically in finalSuspense!)
    const triggerWheelTick = () => {
      if (stopped) return;
      const t = ctx.currentTime;

      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      // Bright crisp wooden/steel peg snap
      const pitch = inFinalSuspense ? 1580 : 1280 + Math.random() * 140;
      osc.frequency.setValueAtTime(pitch, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.022);

      const amp = inFinalSuspense ? 0.3 : 0.16;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(amp, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.028);

      osc.connect(g);
      g.connect(bedMaster);
      osc.start(t);
      osc.stop(t + 0.032);

      if (inFinalSuspense) {
        // Dramatic deceleration: tik-tik... tik... tik......
        tickIntervalMs = Math.min(265, Math.round(tickIntervalMs * 1.24));
      }

      tickTimer = window.setTimeout(triggerWheelTick, tickIntervalMs);
    };

    // 3. Driving Stadium Kick/Tom Pulse
    const triggerKick = () => {
      if (stopped) return;
      const t = ctx.currentTime;

      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(115, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.13);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(kickVolume, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.18);

      osc.connect(g);
      g.connect(bedMaster);
      osc.start(t);
      osc.stop(t + 0.2);

      kickTimer = window.setTimeout(triggerKick, kickIntervalMs);
    };

    snareTimer = window.setTimeout(triggerSnare, 40);
    tickTimer = window.setTimeout(triggerWheelTick, 30);
    kickTimer = window.setTimeout(triggerKick, 80);

    const escalate = (stepIndex: number, totalDigits: number) => {
      if (stopped) return;
      const ratio =
        totalDigits > 1 ? Math.min(1, (stepIndex + 1) / totalDigits) : 1;
      const t = ctx.currentTime;

      // Tighten snare drumroll & raise volume
      snareIntervalMs = Math.max(54, Math.round(112 - ratio * 56));
      snareVolume = 0.22 + ratio * 0.22;

      // Speed up wheel ticks slightly on middle digits
      if (!inFinalSuspense) {
        tickIntervalMs = Math.max(52, Math.round(70 - ratio * 16));
      }

      // Accelerate stadium kick pulse (430ms -> 215ms double-time!)
      kickIntervalMs = Math.max(210, Math.round((isGrand ? 430 : 460) - ratio * 230));
      kickVolume = 0.34 + ratio * 0.2;

      // Lift pad pitch & filter brightness
      const pitchMult = 1 + ratio * 0.38;
      padA.frequency.exponentialRampToValueAtTime(basePadFreq * pitchMult, t + 0.3);
      padB.frequency.exponentialRampToValueAtTime(
        basePadFreq * pitchMult * 1.008,
        t + 0.3,
      );
      padFilter.frequency.exponentialRampToValueAtTime(
        340 + ratio * 1800,
        t + 0.35,
      );
      padGain.gain.linearRampToValueAtTime(0.14 + ratio * 0.18, t + 0.3);
    };

    const finalSuspense = () => {
      if (stopped || inFinalSuspense) return;
      inFinalSuspense = true;
      tickIntervalMs = 82;

      const t = ctx.currentTime;

      // Aggressive Cinema Pitch Riser (1.15s jet-engine adrenaline sweep!)
      const riserOsc1 = ctx.createOscillator();
      const riserOsc2 = ctx.createOscillator();
      riserOsc1.type = "sawtooth";
      riserOsc2.type = "triangle";
      riserOsc1.frequency.setValueAtTime(165, t);
      riserOsc1.frequency.exponentialRampToValueAtTime(880, t + 1.15);
      riserOsc2.frequency.setValueAtTime(247, t);
      riserOsc2.frequency.exponentialRampToValueAtTime(1318, t + 1.15);

      const riserFilter = ctx.createBiquadFilter();
      riserFilter.type = "bandpass";
      riserFilter.Q.setValueAtTime(2.4, t);
      riserFilter.frequency.setValueAtTime(380, t);
      riserFilter.frequency.exponentialRampToValueAtTime(4600, t + 1.15);

      const riserGain = ctx.createGain();
      riserGain.gain.setValueAtTime(0.0001, t);
      riserGain.gain.linearRampToValueAtTime(0.36, t + 1.08);
      riserGain.gain.exponentialRampToValueAtTime(0.0008, t + 1.18);

      riserOsc1.connect(riserFilter);
      riserOsc2.connect(riserFilter);
      riserFilter.connect(riserGain);
      riserGain.connect(bedMaster);

      riserOsc1.start(t);
      riserOsc2.start(t);
      riserOsc1.stop(t + 1.2);
      riserOsc2.stop(t + 1.2);
      activeExtraNodes.push(riserOsc1, riserOsc2);

      // Dramatic Silence Breath: cut tension bed cleanly 180ms before the final lock!
      silenceTimer = window.setTimeout(() => {
        if (stopped) return;
        if (snareTimer !== undefined) window.clearTimeout(snareTimer);
        if (kickTimer !== undefined) window.clearTimeout(kickTimer);
        const cutT = ctx.currentTime;
        padGain.gain.cancelScheduledValues(cutT);
        padGain.gain.setValueAtTime(Math.max(0.0001, padGain.gain.value), cutT);
        padGain.gain.exponentialRampToValueAtTime(0.0001, cutT + 0.06);
      }, 1180);
    };

    const stop = () => {
      if (stopped) return;
      stopped = true;
      if (snareTimer !== undefined) window.clearTimeout(snareTimer);
      if (tickTimer !== undefined) window.clearTimeout(tickTimer);
      if (kickTimer !== undefined) window.clearTimeout(kickTimer);
      if (silenceTimer !== undefined) window.clearTimeout(silenceTimer);

      const t = ctx.currentTime;
      try {
        bedMaster.gain.cancelScheduledValues(t);
        bedMaster.gain.setValueAtTime(Math.max(0.0001, bedMaster.gain.value), t);
        bedMaster.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);

        const stopAt = t + 0.1;
        padA.stop(stopAt);
        padB.stop(stopAt);
        activeExtraNodes.forEach((n) => {
          try {
            n.stop(stopAt);
          } catch {
            // Ignore already stopped
          }
        });
      } catch {
        // Ignore already-stopped nodes
      }
    };

    return { escalate, finalSuspense, stop };
  } catch {
    return noop;
  }
}

/**
 * Heavy Precision Vault-Lock Slam + Ascending Heroic Bell Chime when a digit locks.
 */
export function playReelTickSound(
  digitIndex = 0,
  totalDigits = 4,
  tier?: number | null,
  customUrl?: string | null,
): void {
  // Hybrid Studio Audio Mode: play custom uploaded digit-lock slam if configured
  if (typeof window !== "undefined" && customUrl) {
    try {
      const audio = new Audio(customUrl);
      audio.volume = 0.95;
      // Subtle ascending pitch across locked digits for musical tension
      try {
        audio.playbackRate = Math.min(1.22, 0.96 + digitIndex * 0.05);
      } catch {
        // Ignore if unsupported
      }
      audio.play().catch(() => {
        playReelTickSound(digitIndex, totalDigits, tier, null);
      });
      return;
    } catch {
      // Fall through to built-in synthesizer
    }
  }

  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const bus = getMasterBus(ctx);
    const now = ctx.currentTime;

    const isFinal = totalDigits > 0 && digitIndex >= totalDigits - 1;
    const isGrand = tier === 1 || tier === 2;

    // Ascending Heroic Major scale (C5, D5, E5, G5, A5, B5, C6)
    const scaleHz = [523.25, 587.33, 659.25, 783.99, 880.0, 987.77, 1046.5];
    const chimeHz = scaleHz[Math.min(digitIndex, scaleHz.length - 1)] ?? 523.25;

    // 1. Heavy punchy vault slam (sub-bass impact)
    const thumpOsc = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thumpOsc.type = "sine";
    thumpOsc.frequency.setValueAtTime(isFinal ? 220 : 175, now);
    thumpOsc.frequency.exponentialRampToValueAtTime(isFinal ? 32 : 44, now + 0.16);

    thumpGain.gain.setValueAtTime(isFinal ? 0.78 : 0.52, now);
    thumpGain.gain.exponentialRampToValueAtTime(
      0.001,
      now + (isFinal ? 0.3 : 0.18),
    );

    thumpOsc.connect(thumpGain);
    thumpGain.connect(bus.dry);
    if (isFinal) thumpGain.connect(bus.wet);
    thumpOsc.start(now);
    thumpOsc.stop(now + 0.32);

    // 2. Sharp metallic steel-latch snap
    const clickSrc = ctx.createBufferSource();
    clickSrc.buffer = getNoiseBuffer(ctx);
    const clickFilter = ctx.createBiquadFilter();
    clickFilter.type = "highpass";
    clickFilter.frequency.setValueAtTime(2000, now);

    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(isFinal ? 0.48 : 0.36, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    clickSrc.connect(clickFilter);
    clickFilter.connect(clickGain);
    clickGain.connect(bus.dry);
    clickSrc.start(now);
    clickSrc.stop(now + 0.05);

    // 3. Ascending resonant brassy bell chime
    const panPos =
      totalDigits > 1 ? -0.45 + (digitIndex / (totalDigits - 1)) * 0.9 : 0;
    const panner = createStereoPanner(ctx, panPos);
    panner.connect(bus.dry);
    panner.connect(bus.wet);

    const chimeOsc = ctx.createOscillator();
    const overtoneOsc = ctx.createOscillator();
    chimeOsc.type = "triangle";
    overtoneOsc.type = "sine";
    chimeOsc.frequency.setValueAtTime(chimeHz, now);
    overtoneOsc.frequency.setValueAtTime(chimeHz * 2, now);

    const chimeGain = ctx.createGain();
    const overtoneGain = ctx.createGain();
    const decay = isFinal ? 0.75 : 0.44;

    chimeGain.gain.setValueAtTime(0.001, now);
    chimeGain.gain.linearRampToValueAtTime(isGrand ? 0.32 : 0.25, now + 0.005);
    chimeGain.gain.exponentialRampToValueAtTime(0.0008, now + decay);

    overtoneGain.gain.setValueAtTime(0.001, now);
    overtoneGain.gain.linearRampToValueAtTime(0.14, now + 0.004);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0008, now + decay * 0.6);

    chimeOsc.connect(chimeGain);
    overtoneOsc.connect(overtoneGain);
    chimeGain.connect(panner);
    overtoneGain.connect(panner);

    chimeOsc.start(now);
    overtoneOsc.start(now);
    chimeOsc.stop(now + decay + 0.05);
    overtoneOsc.stop(now + decay + 0.05);
  } catch {
    // Audio playback failed silently
  }
}

/**
 * Short, suspenseful reveal sting when all rolling digits finish locking
 * (SELECTED stage — awaiting operator verification, no full fanfare yet).
 */
export function playRevealStingSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const bus = getMasterBus(ctx);
    const now = ctx.currentTime;

    // Deep sub-boom accent
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = "sine";
    subOsc.frequency.setValueAtTime(110, now);
    subOsc.frequency.exponentialRampToValueAtTime(36, now + 0.45);
    subGain.gain.setValueAtTime(0.55, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    subOsc.connect(subGain);
    subGain.connect(bus.dry);
    subGain.connect(bus.wet);
    subOsc.start(now);
    subOsc.stop(now + 0.6);

    // Clean warm shimmer chord (C5 + G5 + D6) without crowd/fanfare
    const notes = [523.25, 783.99, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + idx * 0.03);
      g.gain.setValueAtTime(0.0001, now + idx * 0.03);
      g.gain.linearRampToValueAtTime(0.14, now + idx * 0.03 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0006, now + 1.05);

      const panner = createStereoPanner(ctx, (idx - 1) * 0.4);
      osc.connect(g);
      g.connect(panner);
      panner.connect(bus.dry);
      panner.connect(bus.wet);
      osc.start(now + idx * 0.03);
      osc.stop(now + 1.1);
    });
  } catch {
    // Audio playback failed silently
  }
}

/**
 * Crisp, classy 2-note verification chime when operator confirms eligibility (CONFIRMED stage).
 */
export function playVerifiedChimeSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const bus = getMasterBus(ctx);
    const now = ctx.currentTime;

    const notes = [659.25, 987.77]; // E5 -> B5
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.09;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.2, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0006, t + 0.55);

      osc.connect(g);
      g.connect(bus.dry);
      g.connect(bus.wet);
      osc.start(t);
      osc.stop(t + 0.6);
    });
  } catch {
    // Audio playback failed silently
  }
}

/**
 * High-Energy Arena Victory Fanfare ("DA-DA-DAAAA!!"):
 * - Massive Sub-Bass Cannon Drop + Timpani Slam + Stereo Crash Cymbal
 * - Punchy Staccato Brass Stabs into Wide Full-Orchestra Victory Chord
 * - Shimmering Stereo Harp Glissando + Energetic Crowd Cheer & Applause Swell
 */
export function playOrchestralFanfare(
  onEnded?: () => void,
  tier?: number | null,
  customUrl?: string | null,
): void {
  // Hybrid Studio Audio Mode: play custom uploaded victory fanfare MP3/WAV if configured
  if (typeof window !== "undefined" && customUrl) {
    try {
      stopActiveFanfare();
      const audio = new Audio(customUrl);
      audio.volume = 1.0;
      activeFanfareAudio = audio;
      if (onEnded) {
        audio.onended = () => {
          if (activeFanfareAudio === audio) {
            activeFanfareAudio = null;
          }
          onEnded();
        };
      }
      audio.play().catch(() => {
        if (activeFanfareAudio === audio) {
          activeFanfareAudio = null;
        }
        playOrchestralFanfare(onEnded, tier, null);
      });
      return;
    } catch {
      // Fall through to built-in synthesizer
    }
  }

  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const bus = getMasterBus(ctx);
    const now = ctx.currentTime;
    const isGrand = tier === 1 || tier === 2 || tier == null;

    // 1. Massive Sub-Bass Cannon Drop (108Hz -> 28Hz)
    const impactOsc = ctx.createOscillator();
    const impactGain = ctx.createGain();
    impactOsc.type = "sine";
    impactOsc.frequency.setValueAtTime(108, now);
    impactOsc.frequency.exponentialRampToValueAtTime(28, now + 0.75);

    impactGain.gain.setValueAtTime(0.92, now);
    impactGain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);

    impactOsc.connect(impactGain);
    impactGain.connect(bus.dry);
    impactGain.connect(bus.wet);
    impactOsc.start(now);
    impactOsc.stop(now + 1.1);

    // 2. Bright Stereo Crash Cymbal Explosion
    const crashSrc = ctx.createBufferSource();
    crashSrc.buffer = getNoiseBuffer(ctx);
    const crashFilter = ctx.createBiquadFilter();
    crashFilter.type = "highpass";
    crashFilter.frequency.setValueAtTime(3000, now);

    const crashGain = ctx.createGain();
    crashGain.gain.setValueAtTime(0.001, now);
    crashGain.gain.linearRampToValueAtTime(0.36, now + 0.015);
    crashGain.gain.exponentialRampToValueAtTime(0.0008, now + 2.3);

    crashSrc.connect(crashFilter);
    crashFilter.connect(crashGain);
    crashGain.connect(bus.dry);
    crashGain.connect(bus.wet);
    crashSrc.start(now);
    crashSrc.stop(now + 2.4);

    // Helper: Punchy Stadium Brass Horn Section
    const playBrassVoice = (
      freq: number,
      startOffset: number,
      duration: number,
      volume: number,
      pan: number,
    ) => {
      const start = now + startOffset;
      const stop = start + duration;

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const osc3 = ctx.createOscillator();
      osc1.type = "sawtooth";
      osc2.type = "sawtooth";
      osc3.type = "triangle";

      osc1.frequency.setValueAtTime(freq, start);
      osc2.frequency.setValueAtTime(freq * 1.0055, start);
      osc3.frequency.setValueAtTime(freq * 0.5, start);

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.setValueAtTime(5.8, start);
      lfoGain.gain.setValueAtTime(0.001, start);
      lfoGain.gain.linearRampToValueAtTime(freq * 0.0065, start + 0.3);
      lfo.connect(lfoGain);
      lfoGain.connect(osc1.frequency);

      // Punchy brass horn bite on attack
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.Q.setValueAtTime(2.2, start);
      filter.frequency.setValueAtTime(550, start);
      filter.frequency.exponentialRampToValueAtTime(
        Math.min(5400, freq * 5.8),
        start + 0.06,
      );
      filter.frequency.exponentialRampToValueAtTime(
        Math.min(2800, freq * 3.1),
        stop - 0.08,
      );

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(volume, start + 0.025);
      env.gain.setValueAtTime(
        volume * 0.9,
        start + Math.max(0.06, duration * 0.68),
      );
      env.gain.exponentialRampToValueAtTime(0.0008, stop);

      const panner = createStereoPanner(ctx, pan);

      osc1.connect(filter);
      osc2.connect(filter);
      osc3.connect(filter);
      filter.connect(env);
      env.connect(panner);
      panner.connect(bus.dry);
      panner.connect(bus.wet);

      osc1.start(start);
      osc2.start(start);
      osc3.start(start);
      lfo.start(start);

      osc1.stop(stop + 0.04);
      osc2.stop(stop + 0.04);
      osc3.stop(stop + 0.04);
      lfo.stop(stop + 0.04);
    };

    // 3. Punchy Triplet Staccato Brass Stabs: "DA - DA - DA - DAAAA!!"
    playBrassVoice(392.0, 0.0, 0.14, 0.26, -0.4); // G4
    playBrassVoice(523.25, 0.0, 0.14, 0.24, 0.4); // C5
    playBrassVoice(523.25, 0.15, 0.14, 0.26, -0.3); // C5
    playBrassVoice(659.25, 0.15, 0.14, 0.24, 0.3); // E5
    playBrassVoice(659.25, 0.3, 0.16, 0.27, -0.25); // E5
    playBrassVoice(783.99, 0.3, 0.16, 0.25, 0.25); // G5

    // 4. Massive Victory Sustained Chord (C Major 9th) + Second Timpani Hit at t = 0.46s
    const chordStart = 0.46;
    const chordLen = isGrand ? 3.3 : 2.6;

    const timp2 = ctx.createOscillator();
    const timp2Gain = ctx.createGain();
    timp2.type = "sine";
    timp2.frequency.setValueAtTime(130, now + chordStart);
    timp2.frequency.exponentialRampToValueAtTime(42, now + chordStart + 0.35);
    timp2Gain.gain.setValueAtTime(0.65, now + chordStart);
    timp2Gain.gain.exponentialRampToValueAtTime(0.001, now + chordStart + 0.55);
    timp2.connect(timp2Gain);
    timp2Gain.connect(bus.dry);
    timp2Gain.connect(bus.wet);
    timp2.start(now + chordStart);
    timp2.stop(now + chordStart + 0.6);

    playBrassVoice(130.81, chordStart, chordLen, 0.28, 0.0); // C3 bass brass
    playBrassVoice(196.0, chordStart, chordLen, 0.22, -0.5); // G3
    playBrassVoice(261.63, chordStart, chordLen, 0.24, 0.5); // C4
    playBrassVoice(329.63, chordStart, chordLen, 0.22, -0.35); // E4
    playBrassVoice(392.0, chordStart, chordLen, 0.22, 0.35); // G4
    playBrassVoice(523.25, chordStart, chordLen, 0.25, -0.15); // C5
    playBrassVoice(587.33, chordStart + 0.03, chordLen - 0.08, 0.16, 0.25); // D5 (9th)
    playBrassVoice(783.99, chordStart + 0.06, chordLen - 0.12, 0.18, 0.0); // G5
    if (isGrand) {
      playBrassVoice(1046.5, chordStart + 0.1, chordLen - 0.18, 0.16, 0.0); // C6 triumph peak
    }

    // 5. Shimmering Harp / Celesta Arpeggio Glissando sweeping L -> R
    const arpNotes = [
      523.25, 659.25, 783.99, 987.77, 1046.5, 1174.66, 1318.51, 1567.98, 2093.0,
    ];
    arpNotes.forEach((freq, idx) => {
      const t = now + 0.48 + idx * 0.055;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0006, t + 1.2);

      const panner = createStereoPanner(
        ctx,
        -0.75 + (idx / (arpNotes.length - 1)) * 1.5,
      );
      osc.connect(g);
      g.connect(panner);
      panner.connect(bus.dry);
      panner.connect(bus.wet);

      osc.start(t);
      osc.stop(t + 1.25);
    });

    // 6. Energetic Arena Crowd Applause & Cheer Swell (all tiers, louder on Tier 1-2)
    const applauseSrc = ctx.createBufferSource();
    applauseSrc.buffer = getNoiseBuffer(ctx);
    applauseSrc.loop = true;

    const bp1 = ctx.createBiquadFilter();
    bp1.type = "bandpass";
    bp1.frequency.setValueAtTime(1250, now + 0.35);
    bp1.Q.setValueAtTime(0.75, now + 0.35);

    const appGain = ctx.createGain();
    const peakApplause = isGrand ? 0.26 : 0.16;
    appGain.gain.setValueAtTime(0.0001, now + 0.35);
    appGain.gain.linearRampToValueAtTime(peakApplause, now + 1.05);
    appGain.gain.setValueAtTime(peakApplause * 0.88, now + 2.5);
    appGain.gain.exponentialRampToValueAtTime(0.0008, now + 4.1);

    applauseSrc.connect(bp1);
    bp1.connect(appGain);
    appGain.connect(bus.wet);

    applauseSrc.start(now + 0.35);
    applauseSrc.stop(now + 4.2);

    if (onEnded) {
      window.setTimeout(onEnded, isGrand ? 3900 : 3000);
    }
  } catch {
    // Ignore audio errors
  }
}

/**
 * Stereo-panned arena firework burst:
 * - Deep mortar boom + explosive crack + cascading sparkling crackle pops
 */
export function playFireworkBurstSound(pan = 0): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const bus = getMasterBus(ctx);
    const now = ctx.currentTime;

    const panner = createStereoPanner(ctx, pan);
    panner.connect(bus.dry);
    panner.connect(bus.wet);

    // 1. Deep Arena Mortar Boom
    const boomOsc = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boomOsc.type = "sine";
    boomOsc.frequency.setValueAtTime(140 + Math.random() * 25, now);
    boomOsc.frequency.exponentialRampToValueAtTime(28, now + 0.36);

    boomGain.gain.setValueAtTime(0.52, now);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    boomOsc.connect(boomGain);
    boomGain.connect(panner);
    boomOsc.start(now);
    boomOsc.stop(now + 0.48);

    // 2. Explosive Burst Crack
    const burstSrc = ctx.createBufferSource();
    burstSrc.buffer = getNoiseBuffer(ctx);
    const burstFilter = ctx.createBiquadFilter();
    burstFilter.type = "bandpass";
    burstFilter.frequency.setValueAtTime(980 + Math.random() * 620, now);
    burstFilter.Q.setValueAtTime(0.7, now);

    const burstGain = ctx.createGain();
    burstGain.gain.setValueAtTime(0.46, now);
    burstGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    burstSrc.connect(burstFilter);
    burstFilter.connect(burstGain);
    burstGain.connect(panner);
    burstSrc.start(now);
    burstSrc.stop(now + 0.35);

    // 3. Multi-tap Sparkling Crackle Tails
    const crackleCount = 6 + Math.floor(Math.random() * 4);
    for (let i = 0; i < crackleCount; i++) {
      const offset = 0.14 + Math.random() * 0.55;
      const popSrc = ctx.createBufferSource();
      popSrc.buffer = getNoiseBuffer(ctx);

      const popFilter = ctx.createBiquadFilter();
      popFilter.type = "highpass";
      popFilter.frequency.setValueAtTime(
        3200 + Math.random() * 2600,
        now + offset,
      );

      const popGain = ctx.createGain();
      popGain.gain.setValueAtTime(0.0001, now + offset);
      popGain.gain.linearRampToValueAtTime(
        0.14 + Math.random() * 0.08,
        now + offset + 0.004,
      );
      popGain.gain.exponentialRampToValueAtTime(0.0008, now + offset + 0.045);

      const popPanner = createStereoPanner(
        ctx,
        pan + (Math.random() - 0.5) * 0.35,
      );
      popSrc.connect(popFilter);
      popFilter.connect(popGain);
      popGain.connect(popPanner);
      popPanner.connect(bus.wet);

      popSrc.start(now + offset, Math.random() * 0.8, 0.06);
    }
  } catch {
    // Ignore audio errors
  }
}
