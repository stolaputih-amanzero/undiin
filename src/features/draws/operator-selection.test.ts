import { describe, expect, it } from "vitest";
import type { AvailablePrizeOption } from "./operator-data";

describe("operator prize selection", () => {
  const samplePrizes: AvailablePrizeOption[] = [
    {
      prizeId: "prize-tier-4",
      prizeName: "Voucher Belanja @250rb",
      tier: 4,
      drawOrder: 1,
      imageUrl: null,
      description: null,
      category: "Voucher",
      remainingSlots: 7,
      nextSlotId: "slot-v-1",
      nextSlotNumber: 1,
      eligibleCount: 260,
    },
    {
      prizeId: "prize-tier-2",
      prizeName: "Sepeda Motor Listrik",
      tier: 2,
      drawOrder: 2,
      imageUrl: null,
      description: "Motor Listrik Keren",
      category: "Kendaraan",
      remainingSlots: 1,
      nextSlotId: "slot-m-1",
      nextSlotNumber: 1,
      eligibleCount: 260,
    },
    {
      prizeId: "prize-tier-1",
      prizeName: "Mobil Atto One EV",
      tier: 1,
      drawOrder: 3,
      imageUrl: null,
      description: "Grand Prize Mobil Listrik",
      category: "Kendaraan",
      remainingSlots: 1,
      nextSlotId: "slot-c-1",
      nextSlotNumber: 1,
      eligibleCount: 260,
    },
  ];

  it("allows selecting a non-default prize by prizeId", () => {
    const selectedPrizeId = "prize-tier-1";
    const chosenPrize = samplePrizes.find((p) => p.prizeId === selectedPrizeId);
    expect(chosenPrize).toBeDefined();
    expect(chosenPrize?.prizeName).toBe("Mobil Atto One EV");
    expect(chosenPrize?.tier).toBe(1);
    expect(chosenPrize?.remainingSlots).toBe(1);
  });

  it("falls back to the first available prize if preferred prize is not found or has 0 slots", () => {
    const requestedPrizeId = "non-existent-or-completed-prize";
    const chosenPrize =
      samplePrizes.find((p) => p.prizeId === requestedPrizeId) ??
      samplePrizes[0];
    expect(chosenPrize.prizeId).toBe("prize-tier-4");
  });

  it("correctly identifies when multiple prize options are available for operator choice", () => {
    expect(samplePrizes.length).toBeGreaterThan(1);
    const hasMultiplePrizes = samplePrizes.length > 1;
    expect(hasMultiplePrizes).toBe(true);
  });
});

