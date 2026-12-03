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

// Non-linear per-step durations (ms) from left to right:
// Fast opening digits eliminate blocks immediately, while the final digit
// stretches out for maximum crowd adrenaline & MC interaction.
const BASE_STEP_DURATIONS_MS = [1300, 1800, 2500, 4000, 4600, 5000];

function getTierMultiplier(tier?: number | null): number {
  if (tier === 1) return 1.25;
  if (tier === 2) return 1.12;
  if (tier === 3) return 1.06;
  return 1.0;
}

export function getReelStepIntervalMs(
  stepIndex: number,
  mode: Props["mode"],
  tier?: number | null,
): number {
  if (mode === "recovery") return 0;
  if (mode === "operator") return 500;

  const base =
    BASE_STEP_DURATIONS_MS[
      Math.min(stepIndex, BASE_STEP_DURATIONS_MS.length - 1)
    ] ?? 5000;
  return Math.round((base * getTierMultiplier(tier)) / 50) * 50;
}

/**
 * Calculates cumulative reel stop timestamp per digit from left to right
 * using non-linear dramatic escalation:
 * - Default / Tier 4+ (4 digits): 1.3s -> 3.1s -> 5.6s -> 9.6s (4.0s final climax)
 * - Tier 3 (4 digits): 1.4s -> 3.3s -> 5.95s -> 10.2s
 * - Tier 2 (4 digits): 1.45s -> 3.45s -> 6.25s -> 10.75s
 * - Tier 1 Grand Prize (4 digits): 1.65s -> 3.9s -> 7.05s -> 12.05s (5.0s final climax)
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

      // Trigger final dramatic deceleration phase ~1.4s before the last digit locks
      if (mode === "full" && isLastStep) {
        const finalInterval = getReelStepIntervalMs(stepIndex, mode, tier);
        const decelLead = Math.min(1450, Math.floor(finalInterval * 0.42));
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
