import { describe, expect, it } from "vitest";
import { getReelStopDurationMs, getReelStopIndex } from "./rolling-reveal";

describe("rolling reveal", () => {
  it("stops each reel on its target digit, including zero", () => {
    expect(getReelStopIndex("0")).toBe(50);
    expect(getReelStopIndex("3")).toBe(53);
    expect(getReelStopIndex("9")).toBe(59);
  });

  it("stops presentation reels left-to-right with non-linear dramatic escalation", () => {
    // Default pace: fast opening digits, long suspenseful final digit (~9.6s for 4 digits)
    expect(
      [0, 1, 2, 3].map((index) => getReelStopDurationMs(index, "full")),
    ).toEqual([1300, 3100, 5600, 9600]);
    expect(
      [0, 1, 2, 3, 4].map((index) => getReelStopDurationMs(index, "full")),
    ).toEqual([1300, 3100, 5600, 9600, 14200]);
  });

  it("makes smaller tier numbers dramatically more suspenseful with longer rolling delays", () => {
    // Tier 1 (Grand Prize): 1.25x non-linear escalation (4 digits = 12.05s, 5.0s final climax)
    expect(
      [0, 1, 2, 3].map((index) => getReelStopDurationMs(index, "full", 1)),
    ).toEqual([1650, 3900, 7050, 12050]);

    // Tier 2 (Hadiah Utama): 1.12x escalation
    expect(
      [0, 1, 2, 3].map((index) => getReelStopDurationMs(index, "full", 2)),
    ).toEqual([1450, 3450, 6250, 10750]);

    // Tier 3 (Hadiah Madya): 1.06x escalation
    expect(
      [0, 1, 2, 3].map((index) => getReelStopDurationMs(index, "full", 3)),
    ).toEqual([1400, 3300, 5950, 10200]);

    // Tier 4+ (Hadiah Hiburan): 1.0x base escalation
    expect(
      [0, 1, 2, 3].map((index) => getReelStopDurationMs(index, "full", 4)),
    ).toEqual([1300, 3100, 5600, 9600]);
  });

  it("keeps the operator reveal short and recovery static", () => {
    expect(getReelStopDurationMs(3, "operator")).toBe(2000); // 4 digits = 2s in operator console
    expect(getReelStopDurationMs(4, "operator")).toBe(2500);
    expect(getReelStopDurationMs(4, "recovery")).toBe(0);
  });

  it("rejects non-digit reel targets", () => {
    expect(() => getReelStopIndex("A")).toThrow(
      "Rolling reveal only supports numeric coupon numbers.",
    );
  });
});
