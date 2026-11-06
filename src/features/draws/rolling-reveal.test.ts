import { describe, expect, it } from "vitest";
import { getReelStopDurationMs, getReelStopIndex } from "./rolling-reveal";

describe("rolling reveal", () => {
  it("stops each reel on its target digit, including zero", () => {
    expect(getReelStopIndex("0")).toBe(50);
    expect(getReelStopIndex("3")).toBe(53);
    expect(getReelStopIndex("9")).toBe(59);
  });

  it("stops presentation reels sequentially from left to right at ~2.5s per digit (~10s for 4 digits)", () => {
    // Default pace: ~2.4s per digit
    expect(
      [0, 1, 2, 3].map((index) => getReelStopDurationMs(index, "full")),
    ).toEqual([2400, 4800, 7200, 9600]);
    expect(
      [0, 1, 2, 3, 4].map((index) => getReelStopDurationMs(index, "full")),
    ).toEqual([2400, 4800, 7200, 9600, 12000]);
  });

  it("makes smaller tier numbers dramatically more suspenseful with longer rolling delays", () => {
    // Tier 1 (Grand Prize): 3.0s per digit (4 digits = 12.0s, 5 digits = 15.0s)
    expect(
      [0, 1, 2, 3, 4].map((index) => getReelStopDurationMs(index, "full", 1)),
    ).toEqual([3000, 6000, 9000, 12000, 15000]);

    // Tier 2 (Hadiah Utama): 2.6s per digit (4 digits = 10.4s)
    expect(
      [0, 1, 2, 3, 4].map((index) => getReelStopDurationMs(index, "full", 2)),
    ).toEqual([2600, 5200, 7800, 10400, 13000]);

    // Tier 3 (Hadiah Madya): 2.5s per digit (4 digits = 10.0s)
    expect(
      [0, 1, 2, 3, 4].map((index) => getReelStopDurationMs(index, "full", 3)),
    ).toEqual([2500, 5000, 7500, 10000, 12500]);

    // Tier 4+ (Hadiah Hiburan): 2.4s per digit (4 digits = 9.6s ~ 10s)
    expect(
      [0, 1, 2, 3, 4].map((index) => getReelStopDurationMs(index, "full", 4)),
    ).toEqual([2400, 4800, 7200, 9600, 12000]);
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
