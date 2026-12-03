import { describe, expect, it } from "vitest";
import { getReelStopDurationMs, getReelStopIndex } from "./rolling-reveal";

describe("rolling reveal", () => {
  it("stops each reel on its target digit, including zero", () => {
    expect(getReelStopIndex("0")).toBe(50);
    expect(getReelStopIndex("3")).toBe(53);
    expect(getReelStopIndex("9")).toBe(59);
  });

  it("stops presentation reels left-to-right with non-linear dramatic escalation", () => {
    // Default / Tier 4+ (Hiburan): snappy ~6.8s for 4 digits
    expect(
      [0, 1, 2, 3].map((index) => getReelStopDurationMs(index, "full")),
    ).toEqual([900, 2100, 3800, 6800]);
    expect(
      [0, 1, 2, 3, 4].map((index) => getReelStopDurationMs(index, "full")),
    ).toEqual([900, 2100, 3800, 6800, 10200]);
  });

  it("makes smaller tier numbers dramatically more suspenseful with wide duration contrast", () => {
    // Tier 1 (Grand Prize / Utama 1): 15.6s for 4 digits (6.8s final climax!)
    expect(
      [0, 1, 2, 3].map((index) => getReelStopDurationMs(index, "full", 1)),
    ).toEqual([1900, 4600, 8800, 15600]);

    // Tier 2 (Hadiah Utama 2): 12.5s for 4 digits
    expect(
      [0, 1, 2, 3].map((index) => getReelStopDurationMs(index, "full", 2)),
    ).toEqual([1500, 3700, 6900, 12500]);

    // Tier 3 (Hadiah Madya): 9.5s for 4 digits
    expect(
      [0, 1, 2, 3].map((index) => getReelStopDurationMs(index, "full", 3)),
    ).toEqual([1200, 2900, 5300, 9500]);

    // Tier 4+ (Hadiah Hiburan): 6.8s for 4 digits
    expect(
      [0, 1, 2, 3].map((index) => getReelStopDurationMs(index, "full", 4)),
    ).toEqual([900, 2100, 3800, 6800]);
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
