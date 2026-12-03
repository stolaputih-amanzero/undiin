"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type Props = {
  number: string;
  mode: "full" | "operator" | "recovery";
  tier?: number | null;
  className?: string;
  onComplete?: () => void;
  onDigitStop?: (digitIndex: number) => void;
  onFinalSuspense?: () => void;
};

const REEL_ROTATIONS = 5;
const TUMBLER_DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

// Wide non-linear per-step durations (ms) from left to right by Prize Tier:
// - Tier 4+ (Hiburan): ~6.8s (snappy for bulk prizes)
// - Tier 3 (Madya): ~9.5s
// - Tier 2 (Utama 2): ~12.5s
// - Tier 1 (Grand Prize / Utama 1): ~15.6s (6.8s on final digit!)
const TIER_STEP_DURATIONS_MS: Record<number, number[]> = {
  1: [1900, 2700, 4200, 6800, 7200],
  2: [1500, 2200, 3200, 5600, 6000],
  3: [1200, 1700, 2400, 4200, 4600],
  4: [900, 1200, 1700, 3000, 3400],
};

export function getReelStepIntervalMs(
  stepIndex: number,
  mode: Props["mode"],
  tier?: number | null,
): number {
  if (mode === "recovery") return 0;
  if (mode === "operator") return 500;

  const bucket =
    tier === 1 ? 1 : tier === 2 ? 2 : tier === 3 ? 3 : 4;
  const steps = TIER_STEP_DURATIONS_MS[bucket] ?? TIER_STEP_DURATIONS_MS[4];
  return steps[Math.min(stepIndex, steps.length - 1)] ?? steps[steps.length - 1];
}

/**
 * Calculates cumulative reel stop timestamp per digit from left to right
 * with wide contrast between Prize Tiers:
 * - Tier 4+ / Hiburan (4 digits): 0.9s -> 2.1s -> 3.8s -> 6.8s
 * - Tier 3 / Madya (4 digits): 1.2s -> 2.9s -> 5.3s -> 9.5s
 * - Tier 2 / Utama 2 (4 digits): 1.5s -> 3.7s -> 6.9s -> 12.5s
 * - Tier 1 / Grand Prize (4 digits): 1.9s -> 4.6s -> 8.8s -> 15.6s
 * - Operator mode: 500ms per digit for quick operator verification
 */
export function getReelStopDurationMs(
  digitIndex: number,
  mode: Props["mode"],
  tier?: number | null,
): number {
  if (mode === "recovery") return 0;
  if (mode === "operator") {
    return (digitIndex + 1) * 500;
  }

  let total = 0;
  for (let i = 0; i <= digitIndex; i++) {
    total += getReelStepIntervalMs(i, mode, tier);
  }
  return total;
}

export function getReelStopIndex(digit: string): number {
  const parsedDigit = Number(digit);
  if (!Number.isInteger(parsedDigit) || parsedDigit < 0 || parsedDigit > 9) {
    throw new Error("Rolling reveal only supports numeric coupon numbers.");
  }
  return REEL_ROTATIONS * 10 + parsedDigit;
}

function ActiveSpinningDigit({
  decelerating = false,
  isFinal = false,
}: {
  decelerating?: boolean;
  isFinal?: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      className={`rolling-digit-tumbler ${isFinal ? "rolling-tumbler-final" : ""} ${decelerating ? "rolling-tumbler-decelerating" : ""}`}
    >
      {TUMBLER_DIGITS.map((d, i) => (
        <span key={i}>{d}</span>
      ))}
    </div>
  );
}

export function RollingReveal({
  number,
  mode,
  tier,
  className,
  onComplete,
  onDigitStop,
  onFinalSuspense,
}: Props) {
  const chars = useMemo(() => number.split(""), [number]);
  const numericIndices = useMemo(
    () =>
      chars
        .map((c, i) => (/^\d$/.test(c) ? i : -1))
        .filter((i) => i !== -1),
    [chars],
  );

  const [activeStep, setActiveStep] = useState<number>(0);
  const [completed, setCompleted] = useState<boolean>(false);
  const [finalDecelerating, setFinalDecelerating] = useState<boolean>(false);

  // If recovery mode, it's always complete and all digits are revealed
  const isComplete = mode === "recovery" || completed;
  const currentActiveIndex =
    mode === "recovery"
      ? chars.length
      : (numericIndices[activeStep] ?? chars.length);

  // Keep stable callback refs to avoid re-triggering effect
  const onCompleteRef = useRef(onComplete);
  const onDigitStopRef = useRef(onDigitStop);
  const onFinalSuspenseRef = useRef(onFinalSuspense);

  useEffect(() => {
    onCompleteRef.current = onComplete;
    onDigitStopRef.current = onDigitStop;
    onFinalSuspenseRef.current = onFinalSuspense;
  }, [onComplete, onDigitStop, onFinalSuspense]);

  useEffect(() => {
    if (mode === "recovery") {
      return;
    }

    const timeouts: number[] = [];

    // Schedule sequential stop from left to right for each digit
    numericIndices.forEach((_charIndex, stepIndex) => {
      const stopDuration = getReelStopDurationMs(stepIndex, mode, tier);
      const isLastStep = stepIndex === numericIndices.length - 1;

      // Trigger final dramatic deceleration phase before the last digit locks
      // Scales up to ~2.2s on Grand Prize Tier 1 for maximum suspense!
      if (mode === "full" && isLastStep) {
        const finalInterval = getReelStepIntervalMs(stepIndex, mode, tier);
        const decelLead = Math.min(2200, Math.floor(finalInterval * 0.4));
        const decelAt = Math.max(0, stopDuration - decelLead);
        const decelT = window.setTimeout(() => {
          setFinalDecelerating(true);
          onFinalSuspenseRef.current?.();
        }, decelAt);
        timeouts.push(decelT);
      }

      const t = window.setTimeout(() => {
        if (isLastStep) {
          setFinalDecelerating(false);
        }
        onDigitStopRef.current?.(stepIndex);
        setActiveStep(stepIndex + 1);
      }, stopDuration);

      timeouts.push(t);
    });

    const finalDuration =
      numericIndices.length > 0
        ? getReelStopDurationMs(numericIndices.length - 1, mode, tier)
        : 0;

    // 240ms dramatic silence breath after final digit locks before celebration explodes
    const finalT = window.setTimeout(() => {
      setCompleted(true);
      onCompleteRef.current?.();
    }, finalDuration + 240);
    timeouts.push(finalT);

    return () => {
      timeouts.forEach((t) => window.clearTimeout(t));
    };
  }, [mode, number, tier, numericIndices]);

  const isGrandPrize = tier === 1;

  return (
    <span
      aria-label={`Nomor kupon ${number}`}
      className={`${className ?? ""} rolling-reveal ${isGrandPrize ? "rolling-reveal-grand" : ""} ${isComplete ? "rolling-reveal-complete" : ""}`}
      role="img"
    >
      {chars.map((char, index) => {
        const isNumeric = /^\d$/.test(char);

        // Symbols and non-digit characters (# is a badge chip, others like YY - are static text)
        if (!isNumeric) {
          if (char === "#") {
            return (
              <span
                aria-hidden="true"
                className="rolling-digit-window lock"
                key={`${index}-${char}`}
              >
                <span className="rolling-digit-char">{char}</span>
              </span>
            );
          }
          return (
            <span
              aria-hidden="true"
              className="rolling-digit-static"
              key={`${index}-${char}`}
            >
              {char}
            </span>
          );
        }

        // Determine digit state: lock (revealed), active (currently spinning), or rolling (waiting with '?')
        const state =
          isComplete || index < currentActiveIndex
            ? "lock"
            : index === currentActiveIndex
              ? "active"
              : "rolling";

        const isFinalDigit =
          numericIndices.length > 0 &&
          index === numericIndices[numericIndices.length - 1];

        return (
          <span
            aria-hidden="true"
            className={`rolling-digit-window ${state} ${isFinalDigit ? "rolling-digit-final" : ""} ${isFinalDigit && finalDecelerating ? "rolling-digit-decelerating" : ""}`}
            key={`${index}-${char}`}
          >
            {state === "lock" ? (
              <span className="rolling-digit-char">{char}</span>
            ) : state === "active" ? (
              <ActiveSpinningDigit
                decelerating={isFinalDigit && finalDecelerating}
                isFinal={isFinalDigit}
              />
            ) : (
              <span className="rolling-digit-char rolling-placeholder">?</span>
            )}
          </span>
        );
      })}
    </span>
  );
}
