import { compareCouponsNaturally, parseCouponParts } from "./block-distribution";

export type CouponListItem = {
  id: string;
  couponNumber: string;
  normalizedNumber: string;
  holderName: string | null;
  blockKey: string | null;
  status: "ACTIVE" | "INACTIVE" | "DISQUALIFIED";
};

export type CouponRangeGroup = {
  key: string;
  startNumber: string;
  endNumber: string;
  startNormalized: string;
  count: number;
  holderName: string | null;
  blockKey: string | null;
  status: "ACTIVE" | "INACTIVE" | "DISQUALIFIED";
  items: CouponListItem[];
};

export type CouponSortField = "number" | "holder" | "count" | "block" | "status";
export type CouponSortDir = "asc" | "desc";
export type CouponStatusFilter = "ALL" | "ACTIVE" | "INACTIVE" | "DISQUALIFIED";

/**
 * Groups naturally sorted coupons into contiguous ranges sharing the same
 * holderName, blockKey, and status. If any coupon in the middle differs in
 * status/holder/block or has a numeric gap, it splits into a separate range.
 */
export function groupCouponsIntoRanges(
  coupons: readonly CouponListItem[],
): CouponRangeGroup[] {
  if (coupons.length === 0) return [];

  const sorted = [...coupons].sort(compareCouponsNaturally);
  const groups: CouponRangeGroup[] = [];

  let currentItems: CouponListItem[] = [sorted[0]];
  let prevParts = parseCouponParts(sorted[0].normalizedNumber);

  const flushGroup = () => {
    const first = currentItems[0];
    const last = currentItems[currentItems.length - 1];
    groups.push({
      key: first.id,
      startNumber: first.couponNumber,
      endNumber: last.couponNumber,
      startNormalized: first.normalizedNumber,
      count: currentItems.length,
      holderName: first.holderName,
      blockKey: first.blockKey,
      status: first.status,
      items: currentItems,
    });
  };

  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    const prev = currentItems[currentItems.length - 1];
    const currParts = parseCouponParts(curr.normalizedNumber);

    const sameAttributes =
      (curr.holderName ?? "") === (prev.holderName ?? "") &&
      (curr.blockKey ?? "") === (prev.blockKey ?? "") &&
      curr.status === prev.status;

    const isContiguous =
      prevParts !== null &&
      currParts !== null &&
      currParts.prefix === prevParts.prefix &&
      currParts.suffix === prevParts.suffix &&
      currParts.numericValue === prevParts.numericValue + 1;

    if (sameAttributes && isContiguous) {
      currentItems.push(curr);
    } else {
      flushGroup();
      currentItems = [curr];
    }
    prevParts = currParts;
  }

  flushGroup();
  return groups;
}

export function filterAndSortCouponRanges(
  ranges: readonly CouponRangeGroup[],
  options: {
    statusFilter?: CouponStatusFilter;
    search?: string;
    sortBy?: CouponSortField;
    sortDir?: CouponSortDir;
  },
): CouponRangeGroup[] {
  const statusFilter = options.statusFilter ?? "ALL";
  const search = (options.search ?? "").trim().toLocaleLowerCase("en-US");
  const sortBy = options.sortBy ?? "number";
  const sortDir = options.sortDir ?? "asc";

  const filtered = ranges.filter((range) => {
    if (statusFilter !== "ALL" && range.status !== statusFilter) {
      return false;
    }
    if (!search) return true;

    if (
      range.holderName?.toLocaleLowerCase("en-US").includes(search) ||
      range.blockKey?.toLocaleLowerCase("en-US").includes(search) ||
      range.startNumber.toLocaleLowerCase("en-US").includes(search) ||
      range.endNumber.toLocaleLowerCase("en-US").includes(search)
    ) {
      return true;
    }

    return range.items.some((item) =>
      item.couponNumber.toLocaleLowerCase("en-US").includes(search),
    );
  });

  const dirMult = sortDir === "desc" ? -1 : 1;

  return [...filtered].sort((a, b) => {
    if (sortBy === "number") {
      return (
        compareCouponsNaturally(
          { normalizedNumber: a.startNormalized },
          { normalizedNumber: b.startNormalized },
        ) * dirMult
      );
    }

    if (sortBy === "count") {
      if (a.count !== b.count) {
        return (a.count - b.count) * dirMult;
      }
      return compareCouponsNaturally(
        { normalizedNumber: a.startNormalized },
        { normalizedNumber: b.startNormalized },
      );
    }

    if (sortBy === "holder") {
      const hasA = Boolean(a.holderName?.trim());
      const hasB = Boolean(b.holderName?.trim());
      if (hasA !== hasB) return hasA ? -1 : 1; // Always keep empty names last
      const cmp = (a.holderName ?? "").localeCompare(b.holderName ?? "", "id-ID");
      if (cmp !== 0) return cmp * dirMult;
    }

    if (sortBy === "block") {
      const hasA = Boolean(a.blockKey?.trim());
      const hasB = Boolean(b.blockKey?.trim());
      if (hasA !== hasB) return hasA ? -1 : 1; // Always keep empty blocks last
      const cmp = (a.blockKey ?? "").localeCompare(b.blockKey ?? "", "en-US");
      if (cmp !== 0) return cmp * dirMult;
    }

    if (sortBy === "status") {
      const cmp = a.status.localeCompare(b.status, "en-US");
      if (cmp !== 0) return cmp * dirMult;
    }

    return compareCouponsNaturally(
      { normalizedNumber: a.startNormalized },
      { normalizedNumber: b.startNormalized },
    );
  });
}

