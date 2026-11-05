import { describe, expect, it } from "vitest";
import { getReelStopDurationMs, getReelStopIndex } from "./rolling-reveal";

describe("rolling reveal", () => {
  it("stops each reel on its target digit, including zero", () => {
    expect(getReelStopIndex("0")).toBe(50);
    expect(getReelStopIndex("3")).toBe(53);
    expect(getReelStopIndex("9")).toBe(59);
  });

  it("stops presentation reels from left to right at the intended pace", () => {
    expect(
      [0, 1, 2, 3].map((index) => getReelStopDurationMs(index, "full")),
    ).toEqual([2000, 2700, 3400, 4100]);
    expect(
      [0, 1, 2, 3, 4].map((index) => getReelStopDurationMs(index, "full")),
    ).toEqual([2000, 2700, 3400, 4100, 4800]);
  });

  it("keeps the operator reveal short and recovery static", () => {
    expect(getReelStopDurationMs(4, "operator")).toBe(1420);
    expect(getReelStopDurationMs(4, "recovery")).toBe(0);
  });

  it("rejects non-digit reel targets", () => {
    expect(() => getReelStopIndex("A")).toThrow(
      "Rolling reveal only supports numeric coupon numbers.",
    );
  });
});
