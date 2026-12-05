import { describe, expect, it } from "vitest";
import {
  filterAndSortCouponRanges,
  groupCouponsIntoRanges,
  type CouponListItem,
} from "./coupon-ranges";

function makeRange(
  start: number,
  end: number,
  holderName: string | null,
  status: CouponListItem["status"] = "ACTIVE",
  blockKey: string | null = null,
): CouponListItem[] {
  const out: CouponListItem[] = [];
  for (let n = start; n <= end; n++) {
    const num = String(n).padStart(4, "0");
    out.push({
      id: `id-${num}`,
      couponNumber: num,
      normalizedNumber: num,
      holderName,
      blockKey,
      status,
    });
  }
  return out;
}

describe("coupon range grouping, filtering, and sorting", () => {
  it("groups contiguous coupons with identical holder, block, and status, and splits on differences", () => {
    const items: CouponListItem[] = [
      ...makeRange(1, 10, "LEPHINA TUMATAR", "ACTIVE", "B01"),
      ...makeRange(11, 20, "LINDA TUNGKA", "ACTIVE", "B01"),
      ...makeRange(331, 340, null, "INACTIVE", null),
    ];
    // Mark 0005 as INACTIVE to verify it splits 0001-0010 into 3 ranges
    items[4] = { ...items[4], status: "INACTIVE", blockKey: null };

    const ranges = groupCouponsIntoRanges(items);
    expect(ranges.map((r) => `${r.startNumber}-${r.endNumber}:${r.status}:${r.count}`)).toEqual([
      "0001-0004:ACTIVE:4",
      "0005-0005:INACTIVE:1",
      "0006-0010:ACTIVE:5",
      "0011-0020:ACTIVE:10",
      "0331-0340:INACTIVE:10",
    ]);
  });

  it("filters by status and searches individual coupon numbers inside a range", () => {
    const ranges = groupCouponsIntoRanges([
      ...makeRange(1, 10, "LEPHINA TUMATAR", "ACTIVE", "B01"),
      ...makeRange(331, 340, null, "INACTIVE", null),
    ]);

    const inactiveOnly = filterAndSortCouponRanges(ranges, {
      statusFilter: "INACTIVE",
    });
    expect(inactiveOnly).toHaveLength(1);
    expect(inactiveOnly[0].startNumber).toBe("0331");

    const byInnerNumber = filterAndSortCouponRanges(ranges, {
      search: "0007",
    });
    expect(byInnerNumber).toHaveLength(1);
    expect(byInnerNumber[0].startNumber).toBe("0001");
    expect(byInnerNumber[0].endNumber).toBe("0010");
  });

  it("sorts by holder, count, and number while keeping empty holders last", () => {
    const ranges = groupCouponsIntoRanges([
      ...makeRange(1, 5, "ZARA", "ACTIVE", "B02"),
      ...makeRange(6, 15, "ALICE", "ACTIVE", "B01"),
      ...makeRange(16, 20, null, "INACTIVE", null),
    ]);

    const byHolder = filterAndSortCouponRanges(ranges, {
      sortBy: "holder",
      sortDir: "asc",
    });
    expect(byHolder.map((r) => r.holderName)).toEqual(["ALICE", "ZARA", null]);

    const byCountDesc = filterAndSortCouponRanges(ranges, {
      sortBy: "count",
      sortDir: "desc",
    });
    expect(byCountDesc.map((r) => r.count)).toEqual([10, 5, 5]);
  });
});

