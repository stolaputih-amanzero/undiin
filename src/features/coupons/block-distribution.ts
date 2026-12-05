export type CouponParts = {
  prefix: string;
  numericValue: number;
  digitLength: number;
  suffix: string;
};

export type CouponRef = {
  id: string;
  couponNumber: string;
  normalizedNumber: string;
  status: "ACTIVE" | "INACTIVE" | "DISQUALIFIED";
  blockKey: string | null;
};

export class CouponBlockError extends Error {}

/**
 * Extracts the trailing numeric sequence along with its prefix/suffix
 * so ranges like "9" to "120" or "EVT2026-0009" to "EVT2026-0120"
 * compare numerically rather than lexicographically.
 */
export function parseCouponParts(raw: string): CouponParts | null {
  const normalized = raw.trim().toLocaleUpperCase("en-US");
  if (!normalized) return null;

  const match = /^(.*\D)?(\d+)(\D*)$/.exec(normalized);
  if (!match) return null;

  const prefix = match[1] ?? "";
  const digits = match[2];
  const suffix = match[3] ?? "";
  const numericValue = Number.parseInt(digits, 10);
  if (!Number.isSafeInteger(numericValue)) return null;

  return {
    prefix,
    numericValue,
    digitLength: digits.length,
    suffix,
  };
}

export function compareCouponsNaturally(
  a: Pick<CouponRef, "normalizedNumber">,
  b: Pick<CouponRef, "normalizedNumber">,
): number {
  const partsA = parseCouponParts(a.normalizedNumber);
  const partsB = parseCouponParts(b.normalizedNumber);

  if (partsA && partsB) {
    if (partsA.prefix !== partsB.prefix) {
      return partsA.prefix.localeCompare(partsB.prefix, "en-US");
    }
    if (partsA.suffix !== partsB.suffix) {
      return partsA.suffix.localeCompare(partsB.suffix, "en-US");
    }
    if (partsA.numericValue !== partsB.numericValue) {
      return partsA.numericValue - partsB.numericValue;
    }
  }

  return a.normalizedNumber.localeCompare(b.normalizedNumber, "en-US");
}

/**
 * Poka-Yoke range matcher: validates prefix/suffix consistency and start <= end,
 * then selects all coupons within [startNum, endNum] in natural numeric order.
 */
export function filterCouponsByRange<T extends CouponRef>(
  coupons: readonly T[],
  startInput: string,
  endInput: string,
): T[] {
  const start = parseCouponParts(startInput);
  const end = parseCouponParts(endInput);

  if (!start || !end) {
    throw new CouponBlockError(
      "Nomor awal dan nomor akhir harus mengandung angka (contoh: 0501 sampai 0800).",
    );
  }
  if (start.prefix !== end.prefix || start.suffix !== end.suffix) {
    throw new CouponBlockError(
      `Format prefix/suffix tidak cocok ("${start.prefix}...${start.suffix}" vs "${end.prefix}...${end.suffix}"). Pastikan nomor awal dan akhir memiliki awalan/akhiran yang sama.`,
    );
  }
  if (start.numericValue > end.numericValue) {
    throw new CouponBlockError(
      `Nomor awal (${startInput.trim()}) tidak boleh lebih besar dari nomor akhir (${endInput.trim()}).`,
    );
  }

  const matched: T[] = [];
  for (const coupon of coupons) {
    const parts = parseCouponParts(coupon.normalizedNumber);
    if (!parts) continue;
    if (
      parts.prefix === start.prefix &&
      parts.suffix === start.suffix &&
      parts.numericValue >= start.numericValue &&
      parts.numericValue <= end.numericValue
    ) {
      matched.push(coupon);
    }
  }

  return matched.sort(compareCouponsNaturally);
}

/**
 * Poka-Yoke list matcher: trims, deduplicates, matches existing coupons,
 * and reports any unknown coupon numbers so typos are immediately visible.
 */
export function filterCouponsByList<T extends CouponRef>(
  coupons: readonly T[],
  rawText: string,
): { matched: T[]; notFound: string[] } {
  const tokens = rawText
    .split(/[\r\n,;\t]+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

  if (tokens.length === 0) {
    throw new CouponBlockError("Masukkan minimal satu nomor kupon.");
  }

  const byNormalized = new Map<string, T>();
  for (const coupon of coupons) {
    byNormalized.set(coupon.normalizedNumber, coupon);
  }

  const matched: T[] = [];
  const notFound: string[] = [];
  const seen = new Set<string>();

  for (const token of tokens) {
    const normalized = token.toLocaleUpperCase("en-US");
    if (seen.has(normalized)) continue;
    seen.add(normalized);

    const found = byNormalized.get(normalized);
    if (found) {
      matched.push(found);
    } else {
      notFound.push(token);
    }
  }

  return {
    matched: matched.sort(compareCouponsNaturally),
    notFound,
  };
}

export type BlockDistributionSummary = {
  blockKey: string;
  count: number;
  firstCoupon: string;
  lastCoupon: string;
};

export type BalancedBlockResult = {
  assignments: Array<{ id: string; blockKey: string }>;
  blocks: BlockDistributionSummary[];
  blockCount: number;
  activeCount: number;
  minPerBlock: number;
  maxPerBlock: number;
};

/**
 * Distributes ACTIVE coupons into exact K balanced blocks (B01..BK)
 * in natural numeric order so the difference between any two blocks is at most 1 coupon.
 */
export function computeBalancedBlockAssignments(
  activeCoupons: readonly CouponRef[],
  targetBlockCount: number,
): BalancedBlockResult {
  const activeCount = activeCoupons.length;
  if (activeCount === 0) {
    throw new CouponBlockError(
      "Tidak ada kupon berstatus ACTIVE yang dapat dibagi ke blok.",
    );
  }
  if (!Number.isInteger(targetBlockCount) || targetBlockCount < 1) {
    throw new CouponBlockError("Jumlah blok harus berupa bilangan bulat minimal 1.");
  }
  if (targetBlockCount > activeCount) {
    throw new CouponBlockError(
      `Jumlah blok (${targetBlockCount}) tidak boleh melebihi jumlah kupon aktif (${activeCount}).`,
    );
  }

  const sorted = [...activeCoupons].sort(compareCouponsNaturally);
  const padWidth = Math.max(2, String(targetBlockCount).length);
  const baseSize = Math.floor(activeCount / targetBlockCount);
  const remainder = activeCount % targetBlockCount;

  const assignments: Array<{ id: string; blockKey: string }> = [];
  const blocks: BlockDistributionSummary[] = [];

  let cursor = 0;
  for (let b = 0; b < targetBlockCount; b++) {
    const size = baseSize + (b < remainder ? 1 : 0);
    const blockKey = `B${String(b + 1).padStart(padWidth, "0")}`;
    const slice = sorted.slice(cursor, cursor + size);
    cursor += size;

    for (const coupon of slice) {
      assignments.push({ id: coupon.id, blockKey });
    }

    blocks.push({
      blockKey,
      count: slice.length,
      firstCoupon: slice[0]?.couponNumber ?? "",
      lastCoupon: slice[slice.length - 1]?.couponNumber ?? "",
    });
  }

  return {
    assignments,
    blocks,
    blockCount: targetBlockCount,
    activeCount,
    minPerBlock: baseSize,
    maxPerBlock: remainder > 0 ? baseSize + 1 : baseSize,
  };
}

