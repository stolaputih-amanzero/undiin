"use client";

import { useEffect, useState } from "react";
import type { CSSProperties } from "react";

type Props = {
  number: string;
  mode: "full" | "operator" | "recovery";
  className?: string;
};

const REEL_ROTATIONS = 5;
const REEL_CYCLES = REEL_ROTATIONS + 1;

export function getReelStopDurationMs(
  digitIndex: number,
  mode: Props["mode"],
): number {
  if (mode === "recovery") return 0;
  if (mode === "operator") return 700 + digitIndex * 180;
  return 2000 + digitIndex * 700;
}

export function getReelStopIndex(digit: string): number {
  const parsedDigit = Number(digit);
  if (!Number.isInteger(parsedDigit) || parsedDigit < 0 || parsedDigit > 9) {
    throw new Error("Rolling reveal only supports numeric coupon numbers.");
  }
  return REEL_ROTATIONS * 10 + parsedDigit;
}

export function RollingReveal({ number, mode, className }: Props) {
  const [complete, setComplete] = useState(mode === "recovery");

  useEffect(() => {
    if (mode === "recovery") {
      return;
    }

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reducedMotion) {
      const timeout = window.setTimeout(() => setComplete(true), 0);
      return () => window.clearTimeout(timeout);
    }

    const duration =
      number.length > 0 ? getReelStopDurationMs(number.length - 1, mode) : 0;
    const timeout = window.setTimeout(() => setComplete(true), duration + 250);
    return () => window.clearTimeout(timeout);
  }, [mode, number]);

  return (
    <span
      aria-label={`Nomor kupon ${number}`}
      className={`${className ?? ""} rolling-reveal ${complete ? "rolling-reveal-complete" : ""} ${mode === "recovery" ? "rolling-reveal-recovery" : ""}`}
      role="img"
    >
      {number.split("").map((digit, index) => {
        if (!/^\d$/.test(digit)) {
          return (
            <span
              aria-hidden="true"
              className="rolling-digit-static"
              key={`${index}-${digit}`}
            >
              {digit}
            </span>
          );
        }
        const stopIndex = getReelStopIndex(digit);
        const stopPercent = (stopIndex / (REEL_CYCLES * 10)) * 100;
        const duration = getReelStopDurationMs(index, mode);
        return (
          <span
            aria-hidden="true"
            className="rolling-digit-window"
            key={`${index}-${digit}`}
          >
            <span
              className="rolling-digit-strip"
              style={
                {
                  "--reel-stop": `-${stopPercent}%`,
                  "--reel-duration": `${duration}ms`,
                } as CSSProperties
              }
            >
              {Array.from({ length: REEL_CYCLES }, (_, cycle) =>
                "0123456789"
                  .split("")
                  .map((reelDigit, digitIndex) => (
                    <span key={`${cycle}-${digitIndex}`}>{reelDigit}</span>
                  )),
              )}
            </span>
          </span>
        );
      })}
    </span>
  );
}
