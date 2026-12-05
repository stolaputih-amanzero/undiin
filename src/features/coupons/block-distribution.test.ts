import { describe, expect, it } from "vitest";
import {
  computeBalancedBlockAssignments,
  CouponBlockError,
  filterCouponsByList,
  filterCouponsByRange,
  parseCouponParts,
  type CouponRef,
} from "./block-distribution";

function makeCoupons(count: number, prefix = "", pad = 4): CouponRef[] {
  return Array.from({ length: count }, (_, idx) => {
    const num = `${prefix}${String(idx + 1).padStart(pad, "0")}`;
    return {
      id: `c-${idx + 1}`,
      couponNumber: num,
      normalizedNumber: num.toLocaleUpperCase("en-US"),
      status: "ACTIVE",
      blockKey: null,
    };
  });
}

describe("coupon block distribution & range Poka-Yoke helpers", () => {
  it("parses trailing numeric segments with prefix and suffix", () => {
    expect(parseCouponParts("0501")).toEqual({
      prefix: "",
      numericValue: 501,
      digitLength: 4,
      suffix: "",
    });
    expect(parseCouponParts("evt2026-0009-vip")).toEqual({
      prefix: "EVT2026-",
      numericValue: 9,
      digitLength: 4,
      suffix: "-VIP",
    });
    expect(parseCouponParts("NO-DIGITS")).toBeNull();
  });

  it("filters numeric ranges accurately regardless of leading zeros and rejects reversed/mismatched ranges", () => {
    const coupons = makeCoupons(150);
    const matched = filterCouponsByRange(coupons, "9", "12");
    expect(matched.map((c) => c.couponNumber)).toEqual([
      "0009",
      "0010",
      "0011",
      "0012",
    ]);

    expect(() => filterCouponsByRange(coupons, "100", "50")).toThrow(
      CouponBlockError,
    );
    expect(() => filterCouponsByRange(coupons, "A-001", "B-010")).toThrow(
      CouponBlockError,
    );
  });

  it("matches list tokens and reports typos in notFound", () => {
    const coupons = makeCoupons(10);
    const result = filterCouponsByList(coupons, "0002, 0005\n9999\n0002");
    expect(result.matched.map((c) => c.couponNumber)).toEqual(["0002", "0005"]);
    expect(result.notFound).toEqual(["9999"]);
  });

  it("distributes 5000 coupons across 25 blocks evenly (200 each)", () => {
    const coupons = makeCoupons(5000);
    const result = computeBalancedBlockAssignments(coupons, 25);

    expect(result.blockCount).toBe(25);
    expect(result.minPerBlock).toBe(200);
    expect(result.maxPerBlock).toBe(200);
    expect(result.blocks[0]).toEqual({
      blockKey: "B01",
      count: 200,
      firstCoupon: "0001",
      lastCoupon: "0200",
    });
    expect(result.blocks[24]).toEqual({
      blockKey: "B25",
      count: 200,
      firstCoupon: "4801",
      lastCoupon: "5000",
    });
  });

  it("distributes non-divisible counts with at most 1 coupon difference (no tiny leftover block)", () => {
    const coupons = makeCoupons(5000);
    const result = computeBalancedBlockAssignments(coupons, 30);

    expect(result.blockCount).toBe(30);
    expect(result.minPerBlock).toBe(166);
    expect(result.maxPerBlock).toBe(167);
    expect(result.blocks.filter((b) => b.count === 167)).toHaveLength(20);
    expect(result.blocks.filter((b) => b.count === 166)).toHaveLength(10);
  });

  it("rejects block counts exceeding active coupons", () => {
    const coupons = makeCoupons(10);
    expect(() => computeBalancedBlockAssignments(coupons, 11)).toThrow(
      CouponBlockError,
    );
    expect(() => computeBalancedBlockAssignments(coupons, 0)).toThrow(
      CouponBlockError,
    );
  });
});

