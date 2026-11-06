"use client";

let sharedAudioCtx: AudioContext | null = null;

export function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
    sharedAudioCtx = new AudioContextClass();
  }
  if (sharedAudioCtx.state === "suspended") {
    void sharedAudioCtx.resume();
  }
  return sharedAudioCtx;
}

/**
 * Mechanical tick/lock sound when an individual reel digit comes to a stop.
 */
export function playReelTickSound() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    // Crisp mechanical latch: high snap sliding down quickly
    osc.type = "sine";
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.045);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1400, now);

    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.055);
  } catch {
    // Audio autoplay restrictions gracefully handled
  }
}

/**
 * 4-Stage Majestic Orchestral Fanfare:
 * 1. Drumroll & Timpani crescendo
 * 2. Herald Brass motif
 * 3. 7-Voice C-Major Climax Chord with natural vibrato
 * 4. Crash Cymbal shimmer decay
 */
export function playOrchestralFanfare(onEnded?: () => void) {
  try {
    const ctx = getAudioContext();
    if (!ctx) {
      onEnded?.();
      return;
    }
    const now = ctx.currentTime;

    // Master output with limiter
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.85, now);
    masterGain.connect(ctx.destination);

    // ==========================================
    // 1. DRUMROLL & TIMPANI CRESCENDO (0.0s - 0.75s)
    // ==========================================
    const timpaniOsc = ctx.createOscillator();
    const timpaniGain = ctx.createGain();
    timpaniOsc.type = "sine";
    timpaniOsc.frequency.setValueAtTime(82.4, now); // E2
    timpaniOsc.frequency.exponentialRampToValueAtTime(110, now + 0.7); // A2
    timpaniGain.gain.setValueAtTime(0.12, now);
    timpaniGain.gain.linearRampToValueAtTime(0.55, now + 0.7);
    timpaniGain.gain.exponentialRampToValueAtTime(0.01, now + 0.88);
    timpaniOsc.connect(timpaniGain);
    timpaniGain.connect(masterGain);
    timpaniOsc.start(now);
    timpaniOsc.stop(now + 0.9);

    // Snare roll noise ticks
    for (let i = 0; i < 18; i++) {
      const tickTime = now + (i / 18) * 0.72;
      const noiseBuffer = ctx.createBuffer(
        1,
        ctx.sampleRate * 0.04,
        ctx.sampleRate,
      );
      const output = noiseBuffer.getChannelData(0);
      for (let s = 0; s < noiseBuffer.length; s++) {
        output[s] = Math.random() * 2 - 1;
      }
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuffer;

      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = "bandpass";
      noiseFilter.frequency.setValueAtTime(1800, tickTime);
      noiseFilter.Q.setValueAtTime(1.6, tickTime);

      const noiseGain = ctx.createGain();
      const tickVol = 0.04 + (i / 18) * 0.28;
      noiseGain.gain.setValueAtTime(tickVol, tickTime);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, tickTime + 0.035);

      noiseSrc.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(masterGain);

      noiseSrc.start(tickTime);
      noiseSrc.stop(tickTime + 0.04);
    }

    // ==========================================
    // 2. HERALD BRASS TRUMPETS (0.74s - 1.34s)
    // ==========================================
    const playBrassNote = (
      freq: number,
      start: number,
      duration: number,
      vol = 0.22,
    ) => {
      [-5, 5].forEach((detune) => {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freq, start);
        osc.detune.setValueAtTime(detune, start);

        filter.type = "lowpass";
        filter.frequency.setValueAtTime(freq * 1.5, start);
        filter.frequency.linearRampToValueAtTime(freq * 4.6, start + 0.04);
        filter.frequency.exponentialRampToValueAtTime(
          freq * 2.2,
          start + duration,
        );
        filter.Q.setValueAtTime(3.2, start);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(vol, start + 0.025);
        gain.gain.setValueAtTime(vol * 0.85, start + duration * 0.75);
        gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(masterGain);

        osc.start(start);
        osc.stop(start + duration + 0.05);
      });
    };

    // Heroic fanfare motif: G4 -> C5 -> E5 -> G5
    playBrassNote(392.0, now + 0.74, 0.16, 0.24); // G4
    playBrassNote(523.25, now + 0.92, 0.16, 0.26); // C5
    playBrassNote(659.25, now + 1.1, 0.16, 0.28); // E5

    // ==========================================
    // 3. MAJESTIC CLIMAX CHORD (1.28s - 3.8s)
    // ==========================================
    const chordTime = now + 1.28;
    const chordNotes = [
      { freq: 130.81, vol: 0.35 }, // C3 (Bass foundation)
      { freq: 261.63, vol: 0.25 }, // C4
      { freq: 329.63, vol: 0.22 }, // E4
      { freq: 392.0, vol: 0.22 }, // G4
      { freq: 523.25, vol: 0.26 }, // C5
      { freq: 659.25, vol: 0.2 }, // E5
      { freq: 783.99, vol: 0.24 }, // G5 (Top trumpet shine)
    ];

    chordNotes.forEach(({ freq, vol }) => {
      [-6, 6].forEach((detune) => {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freq, chordTime);
        osc.detune.setValueAtTime(detune, chordTime);

        // Vibrato after 0.5s into climax
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.setValueAtTime(5.5, chordTime);
        lfoGain.gain.setValueAtTime(0, chordTime);
        lfoGain.gain.setValueAtTime(0, chordTime + 0.5);
        lfoGain.gain.linearRampToValueAtTime(4.5, chordTime + 1.2);
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);
        lfo.start(chordTime);
        lfo.stop(chordTime + 2.5);

        filter.type = "lowpass";
        filter.frequency.setValueAtTime(freq * 5.2, chordTime);
        filter.frequency.exponentialRampToValueAtTime(
          freq * 1.8,
          chordTime + 2.4,
        );

        gain.gain.setValueAtTime(0.001, chordTime);
        gain.gain.linearRampToValueAtTime(vol, chordTime + 0.05);
        gain.gain.exponentialRampToValueAtTime(vol * 0.5, chordTime + 1.4);
        gain.gain.exponentialRampToValueAtTime(0.0001, chordTime + 2.5);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(masterGain);

        osc.start(chordTime);
        osc.stop(chordTime + 2.55);
      });
    });

    // ==========================================
    // 4. CRASH CYMBAL SHIMMER (1.28s - 3.8s)
    // ==========================================
    const cymbalBuffer = ctx.createBuffer(
      1,
      ctx.sampleRate * 2.2,
      ctx.sampleRate,
    );
    const cData = cymbalBuffer.getChannelData(0);
    for (let s = 0; s < cymbalBuffer.length; s++) {
      cData[s] = Math.random() * 2 - 1;
    }
    const cymbalSrc = ctx.createBufferSource();
    cymbalSrc.buffer = cymbalBuffer;

    const cymbalHp = ctx.createBiquadFilter();
    cymbalHp.type = "highpass";
    cymbalHp.frequency.setValueAtTime(4200, chordTime);

    const cymbalGain = ctx.createGain();
    cymbalGain.gain.setValueAtTime(0.38, chordTime);
    cymbalGain.gain.exponentialRampToValueAtTime(0.0001, chordTime + 2.2);

    cymbalSrc.connect(cymbalHp);
    cymbalHp.connect(cymbalGain);
    cymbalGain.connect(masterGain);

    cymbalSrc.start(chordTime);
    cymbalSrc.stop(chordTime + 2.25);

    if (onEnded) {
      window.setTimeout(onEnded, 3800);
    }
  } catch {
    onEnded?.();
  }
}

/**
 * Celebratory Firework Boom & Crackle sound for Tier 1 - 3 winners
 */
export function playFireworkBurstSound() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Sub-bass thump (the "boom")
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(35, now + 0.35);

    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.42);

    // Crackle & shimmer burst (filtered noise)
    const noiseLength = Math.floor(ctx.sampleRate * 0.45);
    const buffer = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < noiseLength; i++) {
      data[i] = Math.random() > 0.4 ? (Math.random() * 2 - 1) * 0.7 : 0;
    }
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = buffer;

    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = "bandpass";
    noiseFilter.frequency.setValueAtTime(1800, now);
    noiseFilter.Q.setValueAtTime(2.5, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.18, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    noiseSrc.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(ctx.destination);

    noiseSrc.start(now);
    noiseSrc.stop(now + 0.46);
  } catch {
    // Autoplay handled
  }
}


