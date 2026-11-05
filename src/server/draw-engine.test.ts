import { describe, expect, it } from "vitest";
import {
  buildEligiblePool,
  countWinnersByBlock,
  DrawEngineError,
  getLeastWinnerBlocks,
  NoEligibleCouponsError,
  resolvePrizeSlot,
  selectHybridCoupon,
  selectRandomCoupon,
  type EligibleCoupon,
} from "./draw-engine";
import { HYBRID_BLOCK_STRATEGY } from "../features/events/draw-strategy";

const eligibleCoupons: EligibleCoupon[] = [
  {
    id: "coupon-1",
    eventId: "event-1",
    couponNumber: "0001",
    normalizedNumber: "0001",
    blockKey: "A",
    status: "ACTIVE",
  },
  {
    id: "coupon-2",
    eventId: "event-1",
    couponNumber: "0002",
    normalizedNumber: "0002",
    blockKey: "B",
    status: "ACTIVE",
  },
  {
    id: "coupon-3",
    eventId: "event-1",
    couponNumber: "0003",
    normalizedNumber: "0003",
    blockKey: null,
    status: "ACTIVE",
  },
  {
    id: "coupon-4",
    eventId: "event-1",
    couponNumber: "0004",
    normalizedNumber: "0004",
    blockKey: "A",
    status: "INACTIVE",
  },
];

describe("selectRandomCoupon", () => {
  it("selects exactly one coupon from the eligible pool", () => {
    const selection = selectRandomCoupon(eligibleCoupons);

    expect(eligibleCoupons).toContain(selection);
  });

  it("fails explicitly when the eligible pool is empty", () => {
    expect(() => selectRandomCoupon([])).toThrow(NoEligibleCouponsError);
  });

  it("preserves leading zeroes for a one-coupon pool", () => {
    const selection = selectRandomCoupon([eligibleCoupons[0]]);

    expect(selection.couponNumber).toBe("0001");
  });
});

describe("resolvePrizeSlot", () => {
  const slot = {
    id: "slot-1",
    prizeId: "prize-1",
    slotNumber: 1,
  };
  const prize = {
    id: "prize-1",
    eventId: "event-1",
    name: "Televisi",
    category: "UTAMA",
    tier: 1,
    drawOrder: 1,
    quantity: 1,
    status: "ACTIVE" as const,
    eligibilityRule: null,
  };

  it("resolves non-hiburan prizes to RANDOM for either event strategy", () => {
    expect(
      resolvePrizeSlot({
        eventId: "event-1",
        eventStrategy: "HYBRID",
        blockStrategy: HYBRID_BLOCK_STRATEGY,
        slot,
        prize,
      }),
    ).toMatchObject({
      slotId: "slot-1",
      prizeId: "prize-1",
      strategy: "RANDOM",
    });
  });

  it("resolves hybrid only for Hiburan prizes and validates the block policy", () => {
    const hybrid = resolvePrizeSlot({
      eventId: "event-1",
      eventStrategy: "HYBRID",
      blockStrategy: HYBRID_BLOCK_STRATEGY,
      slot,
      prize: { ...prize, category: "Hiburan" },
    });
    const randomHiburan = resolvePrizeSlot({
      eventId: "event-1",
      eventStrategy: "RANDOM",
      blockStrategy: null,
      slot,
      prize: { ...prize, category: "Hiburan" },
    });

    expect(hybrid.strategy).toBe("HYBRID");
    expect(randomHiburan.strategy).toBe("RANDOM");
    expect(() =>
      resolvePrizeSlot({
        eventId: "event-1",
        eventStrategy: "HYBRID",
        blockStrategy: null,
        slot,
        prize: { ...prize, category: "Hiburan" },
      }),
    ).toThrow(expect.objectContaining({ code: "INVALID_BLOCK_STRATEGY" }));
  });

  it("rejects a slot outside its event or configured quantity", () => {
    expect(() =>
      resolvePrizeSlot({
        eventId: "event-1",
        eventStrategy: "RANDOM",
        blockStrategy: null,
        slot: { ...slot, slotNumber: 2 },
        prize,
      }),
    ).toThrow(expect.objectContaining({ code: "PRIZE_SLOT_NOT_FOUND" }));
  });

  it("fails closed on unsupported prize eligibility criteria", () => {
    expect(() =>
      resolvePrizeSlot({
        eventId: "event-1",
        eventStrategy: "RANDOM",
        blockStrategy: null,
        slot,
        prize: {
          ...prize,
          eligibilityRule: { unsupportedRule: true },
        },
      }),
    ).toThrow(DrawEngineError);
  });
});

describe("selectHybridCoupon", () => {
  it("selects a block with the minimum winner count, then a coupon from that block", () => {
    const eligible = eligibleCoupons.filter((coupon) =>
      ["A", "B"].includes(coupon.blockKey ?? ""),
    );
    const selection = selectHybridCoupon(
      eligible,
      new Map([
        ["A", 4],
        ["B", 2],
      ]),
    );

    expect(selection.blockKey).toBe("B");
    expect(selection.coupon.blockKey).toBe("B");
  });

  it("randomizes among tied minimum-count blocks and excludes empty blocks", () => {
    const candidates = getLeastWinnerBlocks(
      [eligibleCoupons[0], eligibleCoupons[1]],
      new Map([
        ["A", 0],
        ["B", 0],
        ["C", 0],
      ]),
    );

    expect([...candidates.keys()].sort()).toEqual(["A", "B"]);
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const selection = selectHybridCoupon(
        [eligibleCoupons[0], eligibleCoupons[1]],
        new Map([
          ["A", 0],
          ["B", 0],
          ["C", 0],
        ]),
      );
      expect(["A", "B"]).toContain(selection.blockKey);
      expect(selection.coupon.blockKey?.toUpperCase()).toBe(selection.blockKey);
    }
  });

  it("fails explicitly if no eligible coupon has an assigned block", () => {
    expect(() => selectHybridCoupon([eligibleCoupons[2]], new Map())).toThrow(
      NoEligibleCouponsError,
    );
  });

  it("counts winner history case-insensitively by configured block key", () => {
    expect(
      countWinnersByBlock([
        { blockKey: "a" },
        { blockKey: "A" },
        { blockKey: "b" },
        { blockKey: null },
      ]),
    ).toEqual(
      new Map([
        ["A", 2],
        ["B", 1],
      ]),
    );
  });
});

describe("buildEligiblePool", () => {
  it("filters by event, active status, repeat-winner policy, reservations, and prize rules", () => {
    const pool = buildEligiblePool(eligibleCoupons, {
      eventId: "event-1",
      allowRepeatWinner: false,
      confirmedWinnerCouponIds: new Set(["coupon-1"]),
      reservedCouponIds: new Set(["coupon-2"]),
      eligibilityRule: {
        blockKeys: ["a"],
        couponNumbers: ["0001", "0003"],
      },
    });

    expect(pool).toEqual([]);
  });

  it("allows a previous confirmed winner only when repeat winners are enabled", () => {
    const pool = buildEligiblePool(eligibleCoupons, {
      eventId: "event-1",
      allowRepeatWinner: true,
      confirmedWinnerCouponIds: new Set(["coupon-1"]),
      eligibilityRule: { couponNumbers: ["0001"] },
    });

    expect(pool.map((coupon) => coupon.id)).toEqual(["coupon-1"]);
  });

  it("never includes coupons from other events or non-active status", () => {
    const pool = buildEligiblePool(
      [
        ...eligibleCoupons,
        {
          ...eligibleCoupons[0],
          id: "other-event-coupon",
          eventId: "event-2",
        },
        {
          ...eligibleCoupons[0],
          id: "disqualified-coupon",
          status: "DISQUALIFIED",
        },
      ],
      { eventId: "event-1", allowRepeatWinner: true },
    );

    expect(pool.map((coupon) => coupon.id)).toEqual([
      "coupon-1",
      "coupon-2",
      "coupon-3",
    ]);
  });
});
