"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type Props = {
  number: string;
  mode: "full" | "operator" | "recovery";
  tier?: number | null;
  className?: string;
  onComplete?: () => void;
  onDigitStop?: (digitIndex: number) => void;
};

const REEL_ROTATIONS = 5;
const TUMBLER_DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * Calculates reel stop timestamp per digit from left to right based on mode and prize Tier:
 * Target: 1 digit 2.5 - 3 detik (4 digit total ~10-12 detik):
 * - Tier 1 (Grand Prize): 3000ms per digit (4 digit = 12.0s, 5 digit = 15.0s)
 * - Tier 2 (Hadiah Utama): 2600ms per digit (4 digit = 10.4s, 5 digit = 13.0s)
 * - Tier 3 (Hadiah Madya): 2500ms per digit (4 digit = 10.0s, 5 digit = 12.5s)
 * - Tier 4+ (Hadiah Hiburan): 2400ms per digit (4 digit = 9.6s, 5 digit = 12.0s)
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

  // Presentation mode: 1 digit = 2.4s - 3.0s (4 digit ~ 10-12 detik)
  if (tier === 1) {
    return (digitIndex + 1) * 3000;
  }
  if (tier === 2) {
    return (digitIndex + 1) * 2600;
  }
  if (tier === 3) {
    return (digitIndex + 1) * 2500;
  }

  // Tier 4+ or default: 2400ms per digit (4 digits = 9.6s ~ 10 detik)
  return (digitIndex + 1) * 2400;
}

export function getReelStopIndex(digit: string): number {
  const parsedDigit = Number(digit);
  if (!Number.isInteger(parsedDigit) || parsedDigit < 0 || parsedDigit > 9) {
    throw new Error("Rolling reveal only supports numeric coupon numbers.");
  }
  return REEL_ROTATIONS * 10 + parsedDigit;
}

function ActiveSpinningDigit() {
  return (
    <div className="rolling-digit-tumbler" aria-hidden="true">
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

  // If recovery mode, it's always complete and all digits are revealed
  const isComplete = mode === "recovery" || completed;
  const currentActiveIndex =
    mode === "recovery"
      ? chars.length
      : (numericIndices[activeStep] ?? chars.length);

  // Keep stable callback refs to avoid re-triggering effect
  const onCompleteRef = useRef(onComplete);
  const onDigitStopRef = useRef(onDigitStop);

  useEffect(() => {
    onCompleteRef.current = onComplete;
    onDigitStopRef.current = onDigitStop;
  }, [onComplete, onDigitStop]);

  useEffect(() => {
    if (mode === "recovery") {
      return;
    }

    const timeouts: number[] = [];

    // Schedule sequential stop from left to right for each digit
    numericIndices.forEach((_charIndex, stepIndex) => {
      const stopDuration = getReelStopDurationMs(stepIndex, mode, tier);

      const t = window.setTimeout(() => {
        onDigitStopRef.current?.(stepIndex);
        setActiveStep(stepIndex + 1);
      }, stopDuration);

      timeouts.push(t);
    });

    const finalDuration =
      numericIndices.length > 0
        ? getReelStopDurationMs(numericIndices.length - 1, mode, tier)
        : 0;

    const finalT = window.setTimeout(() => {
      setCompleted(true);
      onCompleteRef.current?.();
    }, finalDuration + 250);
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
            className={`rolling-digit-window ${state} ${isFinalDigit ? "rolling-digit-final" : ""}`}
            key={`${index}-${char}`}
          >
            {state === "lock" ? (
              <span className="rolling-digit-char">{char}</span>
            ) : state === "active" ? (
              <ActiveSpinningDigit />
            ) : (
              <span className="rolling-digit-char rolling-placeholder">?</span>
            )}
          </span>
        );
      })}
    </span>
  );
}
