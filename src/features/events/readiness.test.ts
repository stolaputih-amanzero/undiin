import { describe, expect, it } from "vitest";
import { HYBRID_BLOCK_STRATEGY } from "./draw-strategy";
import { getEventReadiness } from "./readiness";

const readyEvent = {
  title: "Gebyar Hadiah",
  couponCount: 5000,
  unresolvedImportCount: 0,
  activePrizeOrders: [
    {
      drawOrder: 1,
      category: "Hiburan",
      tier: 1,
      quantity: 20,
      slotCount: 20,
    },
    {
      drawOrder: 2,
      category: "Utama",
      tier: 2,
      quantity: 1,
      slotCount: 1,
    },
  ],
  unassignedCouponCount: 0,
  activeBlockCount: 5,
  allowRepeatWinner: false,
};

describe("event readiness", () => {
  it("allows random events with imported coupons and ordered active prizes", () => {
    const readiness = getEventReadiness({
      ...readyEvent,
      drawStrategy: "RANDOM",
      blockStrategy: null,
    });

    expect(readiness.isReady).toBe(true);
  });

  it("allows hybrid only with the hiburan category and complete block data", () => {
    const readiness = getEventReadiness({
      ...readyEvent,
      drawStrategy: "HYBRID",
      blockStrategy: HYBRID_BLOCK_STRATEGY,
    });

    expect(readiness.isReady).toBe(true);
  });

  it("blocks hybrid readiness if the hiburan category or block assignment is missing", () => {
    const noHiburanPrize = getEventReadiness({
      ...readyEvent,
      activePrizeOrders: [
        {
          drawOrder: 1,
          category: "Utama",
          tier: 1,
          quantity: 1,
          slotCount: 1,
        },
      ],
      drawStrategy: "HYBRID",
      blockStrategy: HYBRID_BLOCK_STRATEGY,
    });
    const missingBlocks = getEventReadiness({
      ...readyEvent,
      activeBlockCount: 1,
      drawStrategy: "HYBRID",
      blockStrategy: HYBRID_BLOCK_STRATEGY,
    });
    const unassignedCoupons = getEventReadiness({
      ...readyEvent,
      unassignedCouponCount: 1,
      drawStrategy: "HYBRID",
      blockStrategy: HYBRID_BLOCK_STRATEGY,
    });

    expect(noHiburanPrize.isReady).toBe(false);
    expect(missingBlocks.isReady).toBe(false);
    expect(unassignedCoupons.isReady).toBe(false);
  });

  it("blocks hybrid readiness when its saved block policy is invalid", () => {
    const readiness = getEventReadiness({
      ...readyEvent,
      drawStrategy: "HYBRID",
      blockStrategy: {
        ...HYBRID_BLOCK_STRATEGY,
        selectionRule: "RANDOM_GLOBAL",
      },
    });

    expect(readiness.isReady).toBe(false);
    expect(
      readiness.checks.find((check) => check.label === "Strategi undian")
        ?.ready,
    ).toBe(false);
  });

  it("blocks readiness for pending imports and invalid prize order", () => {
    const readiness = getEventReadiness({
      ...readyEvent,
      unresolvedImportCount: 1,
      activePrizeOrders: [
        {
          drawOrder: 1,
          category: "Hiburan",
          tier: 1,
          quantity: 1,
          slotCount: 1,
        },
        {
          drawOrder: 1,
          category: "Utama",
          tier: 1,
          quantity: 1,
          slotCount: 1,
        },
      ],
      drawStrategy: "RANDOM",
      blockStrategy: null,
    });

    expect(readiness.isReady).toBe(false);
    expect(readiness.checks.filter((check) => !check.ready)).toHaveLength(2);
  });

  it("blocks readiness when configured prize quantities do not match persisted slots", () => {
    const readiness = getEventReadiness({
      ...readyEvent,
      activePrizeOrders: [
        {
          drawOrder: 1,
          category: "HIBURAN",
          tier: 1,
          quantity: 20,
          slotCount: 19,
        },
      ],
      drawStrategy: "RANDOM",
      blockStrategy: null,
    });

    expect(readiness.isReady).toBe(false);
    expect(
      readiness.checks.find((check) => check.label === "Konfigurasi hadiah")
        ?.ready,
    ).toBe(false);
  });

  it("blocks active prizes with quantities above the supported slot limit", () => {
    const readiness = getEventReadiness({
      ...readyEvent,
      activePrizeOrders: [
        {
          drawOrder: 1,
          category: "UTAMA",
          tier: 1,
          quantity: 25_001,
          slotCount: 25_001,
        },
      ],
      drawStrategy: "RANDOM",
      blockStrategy: null,
    });

    expect(readiness.isReady).toBe(false);
    expect(
      readiness.checks.find((check) => check.label === "Konfigurasi hadiah")
        ?.ready,
    ).toBe(false);
  });
});
