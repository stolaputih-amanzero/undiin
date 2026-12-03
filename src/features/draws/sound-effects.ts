/**
 * Broadcast-grade Web Audio synthesizer for UNDiin Big Screen & Gala Stage.
 *
 * Features:
 * - Master DynamicsCompressor bus (anti-clipping broadcast punch)
 * - Procedural Stereo Concert Hall Convolution Reverb (warm ballroom acoustics)
 * - Escalating Rolling Tension Bed (sub-bass drone + accelerating heartbeat + mechanical reel whirr)
 * - Precision Vault-Lock Digit Stop (heavy mechanical thump + ascending heroic chime scale)
 * - Cinema Orchestral Fanfare (impact drop + stereo brass ensemble + harp glissando + crash cymbal + arena applause swell)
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

/**
 * Generates a natural stereo Concert Hall Impulse Response (2.3s)
 * with early reflections and warm high-frequency air damping.
 */
function createConcertHallIR(ctx: AudioContext, duration = 2.3): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * duration);
  const impulse = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // Smooth exponential decay with subtle pre-delay swell
      const env =
        i < sampleRate * 0.015
          ? (i / (sampleRate * 0.015)) * 0.35
          : Math.pow(1 - t, 2.75);
      const white = Math.random() * 2 - 1;
      // Simple one-pole lowpass to simulate warm hall absorption over time
      const damp = 0.25 + 0.55 * (1 - t);
      lp = lp + damp * (white - lp);
      data[i] = lp * env * 0.65;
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
    // Pink-ish warm noise via Paul Kellet approximation
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.16;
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
  compressor.threshold.setValueAtTime(-14, ctx.currentTime);
  compressor.knee.setValueAtTime(16, ctx.currentTime);
  compressor.ratio.setValueAtTime(4, ctx.currentTime);
  compressor.attack.setValueAtTime(0.004, ctx.currentTime);
  compressor.release.setValueAtTime(0.18, ctx.currentTime);

  const masterOut = ctx.createGain();
  masterOut.gain.setValueAtTime(0.92, ctx.currentTime);

  const dry = ctx.createGain();
  dry.gain.setValueAtTime(1.0, ctx.currentTime);
  dry.connect(compressor);

  const convolver = ctx.createConvolver();
  convolver.buffer = createConcertHallIR(ctx, 2.3);

  const wet = ctx.createGain();
  wet.gain.setValueAtTime(0.42, ctx.currentTime);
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
    panner.pan.setValueAtTime(Math.max(-0.9, Math.min(0.9, pan)), ctx.currentTime);
    return panner;
  }
  return ctx.createGain();
}

export interface RollingTensionController {
  escalate: (stepIndex: number, totalDigits: number) => void;
  stop: () => void;
}

/**
 * Starts a continuous theatrical suspense audio bed during rolling reveal:
 * - Deep sub-bass cinema tension drone
 * - Warm rising synth riser that opens its filter as digits lock
 * - Subtle precision mechanical drum whirr
 * - Accelerating dramatic heartbeat / timpani pulse
 */
export function startRollingTensionSound(
  tier?: number | null,
): RollingTensionController {
  const noop: RollingTensionController = {
    escalate: () => {},
    stop: () => {},
  };

  try {
    const ctx = getAudioContext();
    if (!ctx) return noop;
    const bus = getMasterBus(ctx);
    const now = ctx.currentTime;
    const isGrand = tier === 1 || tier === 2;

    const bedMaster = ctx.createGain();
    bedMaster.gain.setValueAtTime(0.0001, now);
    bedMaster.gain.linearRampToValueAtTime(isGrand ? 0.42 : 0.32, now + 0.35);
    bedMaster.connect(bus.dry);

    const bedWet = ctx.createGain();
    bedWet.gain.setValueAtTime(0.35, now);
    bedMaster.connect(bedWet);
    bedWet.connect(bus.wet);

    // 1. Sub-bass tension drone (A1 = 55Hz + slightly detuned 55.4Hz)
    const subA = ctx.createOscillator();
    const subB = ctx.createOscillator();
    subA.type = "sine";
    subB.type = "triangle";
    subA.frequency.setValueAtTime(isGrand ? 49 : 55, now);
    subB.frequency.setValueAtTime(isGrand ? 49.4 : 55.4, now);

    const subFilter = ctx.createBiquadFilter();
    subFilter.type = "lowpass";
    subFilter.frequency.setValueAtTime(140, now);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.38, now);

    subA.connect(subFilter);
    subB.connect(subFilter);
    subFilter.connect(subGain);
    subGain.connect(bedMaster);

    // 2. Rising harmonic tension pad (detuned sawtooth pair through sweeping lowpass)
    const padA = ctx.createOscillator();
    const padB = ctx.createOscillator();
    padA.type = "sawtooth";
    padB.type = "sawtooth";
    const basePadFreq = isGrand ? 98 : 110;
    padA.frequency.setValueAtTime(basePadFreq, now);
    padB.frequency.setValueAtTime(basePadFreq * 1.006, now);

    const padFilter = ctx.createBiquadFilter();
    padFilter.type = "lowpass";
    padFilter.frequency.setValueAtTime(240, now);
    padFilter.Q.setValueAtTime(3.2, now);

    const padGain = ctx.createGain();
    padGain.gain.setValueAtTime(0.16, now);

    padA.connect(padFilter);
    padB.connect(padFilter);
    padFilter.connect(padGain);
    padGain.connect(bedMaster);

    // 3. Subtle mechanical precision reel whirr (modulated bandpass noise)
    const whirrSource = ctx.createBufferSource();
    whirrSource.buffer = getNoiseBuffer(ctx);
    whirrSource.loop = true;

    const whirrFilter = ctx.createBiquadFilter();
    whirrFilter.type = "bandpass";
    whirrFilter.frequency.setValueAtTime(1450, now);
    whirrFilter.Q.setValueAtTime(2.6, now);

    const whirrGain = ctx.createGain();
    whirrGain.gain.setValueAtTime(0.08, now);

    const whirrLfo = ctx.createOscillator();
    whirrLfo.type = "sine";
    whirrLfo.frequency.setValueAtTime(14, now);
    const whirrLfoGain = ctx.createGain();
    whirrLfoGain.gain.setValueAtTime(0.04, now);
    whirrLfo.connect(whirrLfoGain);
    whirrLfoGain.connect(whirrGain.gain);

    whirrSource.connect(whirrFilter);
    whirrFilter.connect(whirrGain);
    whirrGain.connect(bedMaster);

    subA.start(now);
    subB.start(now);
    padA.start(now);
    padB.start(now);
    whirrSource.start(now);
    whirrLfo.start(now);

    // 4. Accelerating dramatic heartbeat / muffled timpani pulse
    let stopped = false;
    let pulseIntervalMs = isGrand ? 640 : 700;
    let pulseIntensity = 0.24;
    let pulseTimer: number | undefined;

    const triggerHeartbeat = () => {
      if (stopped) return;
      const t = ctx.currentTime;

      // Double-thump heartbeat (lub-dub)
      const hitOffsets = [0, 0.14];
      hitOffsets.forEach((offset, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        const startHz = idx === 0 ? 96 : 78;
        const endHz = idx === 0 ? 38 : 34;
        osc.frequency.setValueAtTime(startHz, t + offset);
        osc.frequency.exponentialRampToValueAtTime(endHz, t + offset + 0.14);

        const amp = pulseIntensity * (idx === 0 ? 1 : 0.65);
        g.gain.setValueAtTime(0.0001, t + offset);
        g.gain.linearRampToValueAtTime(amp, t + offset + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + offset + 0.19);

        osc.connect(g);
        g.connect(bedMaster);
        osc.start(t + offset);
        osc.stop(t + offset + 0.22);
      });

      pulseTimer = window.setTimeout(triggerHeartbeat, pulseIntervalMs);
    };

    pulseTimer = window.setTimeout(triggerHeartbeat, 180);

    const escalate = (stepIndex: number, totalDigits: number) => {
      if (stopped) return;
      const ratio =
        totalDigits > 1
          ? Math.min(1, (stepIndex + 1) / totalDigits)
          : 1;
      const t = ctx.currentTime;

      // Rise pitch slightly & sweep filter open for cinematic suspense climb
      const pitchMult = 1 + ratio * 0.26;
      padA.frequency.exponentialRampToValueAtTime(basePadFreq * pitchMult, t + 0.4);
      padB.frequency.exponentialRampToValueAtTime(
        basePadFreq * pitchMult * 1.008,
        t + 0.4,
      );
      padFilter.frequency.exponentialRampToValueAtTime(
        260 + ratio * 1150,
        t + 0.45,
      );
      padGain.gain.linearRampToValueAtTime(0.16 + ratio * 0.18, t + 0.4);
      whirrFilter.frequency.exponentialRampToValueAtTime(
        1450 + ratio * 1400,
        t + 0.35,
      );
      whirrLfo.frequency.linearRampToValueAtTime(14 + ratio * 14, t + 0.35);

      // Accelerate heartbeat pulse toward climax
      pulseIntervalMs = Math.max(290, Math.round((isGrand ? 640 : 700) - ratio * 340));
      pulseIntensity = 0.24 + ratio * 0.26;
    };

    const stop = () => {
      if (stopped) return;
      stopped = true;
      if (pulseTimer !== undefined) {
        window.clearTimeout(pulseTimer);
      }
      const t = ctx.currentTime;
      try {
        bedMaster.gain.cancelScheduledValues(t);
        bedMaster.gain.setValueAtTime(Math.max(0.0001, bedMaster.gain.value), t);
        bedMaster.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);

        const stopAt = t + 0.25;
        subA.stop(stopAt);
        subB.stop(stopAt);
        padA.stop(stopAt);
        padB.stop(stopAt);
        whirrSource.stop(stopAt);
        whirrLfo.stop(stopAt);
      } catch {
        // Ignore already-stopped nodes
      }
    };

    return { escalate, stop };
  } catch {
    return noop;
  }
}

/**
 * Heavy Precision Vault-Lock + Ascending Heroic Bell Chime when a digit locks.
 * Passing `digitIndex` and `totalDigits` makes each digit climb musically in pitch!
 */
export function playReelTickSound(
  digitIndex = 0,
  totalDigits = 4,
  tier?: number | null,
): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const bus = getMasterBus(ctx);
    const now = ctx.currentTime;

    const isFinal = totalDigits > 0 && digitIndex >= totalDigits - 1;
    const isGrand = tier === 1 || tier === 2;

    // Ascending Heroic Pentatonic/Major scale (C5, D5, E5, G5, A5, B5, C6)
    const scaleHz = [523.25, 587.33, 659.25, 783.99, 880.0, 987.77, 1046.5];
    const chimeHz = scaleHz[Math.min(digitIndex, scaleHz.length - 1)] ?? 523.25;

    // 1. Heavy mechanical vault thump (physical weight)
    const thumpOsc = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thumpOsc.type = "sine";
    thumpOsc.frequency.setValueAtTime(isFinal ? 195 : 160, now);
    thumpOsc.frequency.exponentialRampToValueAtTime(isFinal ? 36 : 46, now + 0.15);

    thumpGain.gain.setValueAtTime(isFinal ? 0.58 : 0.42, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + (isFinal ? 0.24 : 0.16));

    thumpOsc.connect(thumpGain);
    thumpGain.connect(bus.dry);
    thumpOsc.start(now);
    thumpOsc.stop(now + 0.26);

    // 2. Crisp metallic latch transient click
    const clickSrc = ctx.createBufferSource();
    clickSrc.buffer = getNoiseBuffer(ctx);
    const clickFilter = ctx.createBiquadFilter();
    clickFilter.type = "highpass";
    clickFilter.frequency.setValueAtTime(2200, now);

    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.32, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);

    clickSrc.connect(clickFilter);
    clickFilter.connect(clickGain);
    clickGain.connect(bus.dry);
    clickSrc.start(now);
    clickSrc.stop(now + 0.04);

    // 3. Ascending resonant crystal/brass chime (stereo pan drifts slightly left -> right with digits)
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
    const decay = isFinal ? 0.72 : 0.42;

    chimeGain.gain.setValueAtTime(0.001, now);
    chimeGain.gain.linearRampToValueAtTime(isGrand ? 0.28 : 0.22, now + 0.006);
    chimeGain.gain.exponentialRampToValueAtTime(0.0008, now + decay);

    overtoneGain.gain.setValueAtTime(0.001, now);
    overtoneGain.gain.linearRampToValueAtTime(0.11, now + 0.005);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0008, now + decay * 0.65);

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
 * Cinema-grade Orchestral Victory Fanfare for winner reveal:
 * - Sub-bass cinema impact boom + timpani hit
 * - Stereo-widened warm brass ensemble with resonant brass envelope & vibrato
 * - Shimmering harp / celesta arpeggio glissando across stereo field
 * - Stereo crash cymbal wash + subtle arena applause swell (Tier 1-2)
 */
export function playOrchestralFanfare(
  onEnded?: () => void,
  tier?: number | null,
): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const bus = getMasterBus(ctx);
    const now = ctx.currentTime;
    const isGrand = tier === 1 || tier === 2 || tier == null;

    // 1. Cinema Impact Sub-Drop (88Hz -> 30Hz)
    const impactOsc = ctx.createOscillator();
    const impactGain = ctx.createGain();
    impactOsc.type = "sine";
    impactOsc.frequency.setValueAtTime(92, now);
    impactOsc.frequency.exponentialRampToValueAtTime(30, now + 0.65);

    impactGain.gain.setValueAtTime(0.75, now);
    impactGain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);

    impactOsc.connect(impactGain);
    impactGain.connect(bus.dry);
    impactGain.connect(bus.wet);
    impactOsc.start(now);
    impactOsc.stop(now + 1.0);

    // 2. Stereo Crash Cymbal Swell
    const crashSrc = ctx.createBufferSource();
    crashSrc.buffer = getNoiseBuffer(ctx);
    const crashFilter = ctx.createBiquadFilter();
    crashFilter.type = "highpass";
    crashFilter.frequency.setValueAtTime(3400, now);

    const crashGain = ctx.createGain();
    crashGain.gain.setValueAtTime(0.001, now);
    crashGain.gain.linearRampToValueAtTime(0.28, now + 0.025);
    crashGain.gain.exponentialRampToValueAtTime(0.0008, now + 2.1);

    crashSrc.connect(crashFilter);
    crashFilter.connect(crashGain);
    crashGain.connect(bus.dry);
    crashGain.connect(bus.wet);
    crashSrc.start(now);
    crashSrc.stop(now + 2.2);

    // Helper: Warm Stereo Brass Voice
    const playBrassNote = (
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
      osc2.frequency.setValueAtTime(freq * 1.0045, start); // warm chorus detune
      osc3.frequency.setValueAtTime(freq * 0.5, start); // subtle sub body

      // Subtle expressive vibrato after attack
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.setValueAtTime(5.4, start);
      lfoGain.gain.setValueAtTime(0.001, start);
      lfoGain.gain.linearRampToValueAtTime(freq * 0.006, start + 0.35);
      lfo.connect(lfoGain);
      lfoGain.connect(osc1.frequency);

      // Brass filter envelope: blooms bright on attack, settles warm
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.Q.setValueAtTime(1.8, start);
      filter.frequency.setValueAtTime(420, start);
      filter.frequency.exponentialRampToValueAtTime(
        Math.min(4800, freq * 5.2),
        start + 0.09,
      );
      filter.frequency.exponentialRampToValueAtTime(
        Math.min(2600, freq * 3.0),
        stop - 0.1,
      );

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(volume, start + 0.045);
      env.gain.setValueAtTime(volume * 0.88, start + Math.max(0.08, duration * 0.65));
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

    // 3. Regal Fanfare Pickup (G4 -> C5 -> E5 -> G5)
    playBrassNote(392.0, 0.0, 0.24, 0.2, -0.35); // G4
    playBrassNote(523.25, 0.16, 0.24, 0.22, 0.35); // C5
    playBrassNote(659.25, 0.32, 0.26, 0.23, -0.25); // E5

    // 4. Grand Victory Sustained Chord (C Major 9th) at t = 0.52s
    const chordStart = 0.5;
    const chordLen = isGrand ? 3.2 : 2.5;
    playBrassNote(130.81, chordStart, chordLen, 0.24, 0.0); // C3 bass brass
    playBrassNote(196.0, chordStart, chordLen, 0.2, -0.45); // G3
    playBrassNote(261.63, chordStart, chordLen, 0.22, 0.45); // C4
    playBrassNote(329.63, chordStart, chordLen, 0.2, -0.3); // E4
    playBrassNote(392.0, chordStart, chordLen, 0.2, 0.3); // G4
    playBrassNote(523.25, chordStart, chordLen, 0.22, -0.15); // C5
    playBrassNote(587.33, chordStart + 0.04, chordLen - 0.1, 0.14, 0.25); // D5 (lush 9th)
    if (isGrand) {
      playBrassNote(783.99, chordStart + 0.08, chordLen - 0.15, 0.16, 0.0); // G5
      playBrassNote(1046.5, chordStart + 0.14, chordLen - 0.2, 0.14, 0.0); // C6 triumph peak
    }

    // 5. Shimmering Harp / Celesta Arpeggio Glissando sweeping L -> R
    const arpNotes = [
      523.25, 659.25, 783.99, 987.77, 1046.5, 1174.66, 1318.51, 1567.98, 2093.0,
    ];
    arpNotes.forEach((freq, idx) => {
      const t = now + 0.52 + idx * 0.065;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0006, t + 1.15);

      const panner = createStereoPanner(
        ctx,
        -0.75 + (idx / (arpNotes.length - 1)) * 1.5,
      );
      osc.connect(g);
      g.connect(panner);
      panner.connect(bus.dry);
      panner.connect(bus.wet);

      osc.start(t);
      osc.stop(t + 1.2);
    });

    // 6. Warm Arena Applause Swell for Grand Prizes (Tier 1-2)
    if (isGrand) {
      const applauseSrc = ctx.createBufferSource();
      applauseSrc.buffer = getNoiseBuffer(ctx);
      applauseSrc.loop = true;

      const bp1 = ctx.createBiquadFilter();
      bp1.type = "bandpass";
      bp1.frequency.setValueAtTime(1150, now + 0.45);
      bp1.Q.setValueAtTime(0.85, now + 0.45);

      const appGain = ctx.createGain();
      appGain.gain.setValueAtTime(0.0001, now + 0.45);
      appGain.gain.linearRampToValueAtTime(0.18, now + 1.35);
      appGain.gain.setValueAtTime(0.16, now + 2.5);
      appGain.gain.exponentialRampToValueAtTime(0.0008, now + 4.0);

      applauseSrc.connect(bp1);
      bp1.connect(appGain);
      appGain.connect(bus.wet);

      applauseSrc.start(now + 0.45);
      applauseSrc.stop(now + 4.1);
    }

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
 * - Pass `pan` (-0.85 left to +0.85 right) to match the visual burst X coordinate!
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
    boomOsc.frequency.setValueAtTime(135 + Math.random() * 25, now);
    boomOsc.frequency.exponentialRampToValueAtTime(28, now + 0.36);

    boomGain.gain.setValueAtTime(0.46, now);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    boomOsc.connect(boomGain);
    boomGain.connect(panner);
    boomOsc.start(now);
    boomOsc.stop(now + 0.48);

    // 2. Explosive Burst Crack (bandpass noise)
    const burstSrc = ctx.createBufferSource();
    burstSrc.buffer = getNoiseBuffer(ctx);
    const burstFilter = ctx.createBiquadFilter();
    burstFilter.type = "bandpass";
    burstFilter.frequency.setValueAtTime(950 + Math.random() * 600, now);
    burstFilter.Q.setValueAtTime(0.7, now);

    const burstGain = ctx.createGain();
    burstGain.gain.setValueAtTime(0.42, now);
    burstGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    burstSrc.connect(burstFilter);
    burstFilter.connect(burstGain);
    burstGain.connect(panner);
    burstSrc.start(now);
    burstSrc.stop(now + 0.35);

    // 3. Multi-tap Sparkling Crackle Tails (staggered micro-pops)
    const crackleCount = 6 + Math.floor(Math.random() * 4);
    for (let i = 0; i < crackleCount; i++) {
      const offset = 0.14 + Math.random() * 0.55;
      const popSrc = ctx.createBufferSource();
      popSrc.buffer = getNoiseBuffer(ctx);

      const popFilter = ctx.createBiquadFilter();
      popFilter.type = "highpass";
      popFilter.frequency.setValueAtTime(3200 + Math.random() * 2600, now + offset);

      const popGain = ctx.createGain();
      popGain.gain.setValueAtTime(0.0001, now + offset);
      popGain.gain.linearRampToValueAtTime(0.12 + Math.random() * 0.08, now + offset + 0.004);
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
