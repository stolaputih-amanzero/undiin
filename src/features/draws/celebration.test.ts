import { describe, expect, it } from "vitest";

describe("celebration fireworks by tier", () => {
  it("enables fireworks only for Tier 1, 2, and 3", () => {
    const hasFireworks = (tier?: number | null) =>
      typeof tier === "number" && tier >= 1 && tier <= 3;

    expect(hasFireworks(1)).toBe(true);
    expect(hasFireworks(2)).toBe(true);
    expect(hasFireworks(3)).toBe(true);
    expect(hasFireworks(4)).toBe(false);
    expect(hasFireworks(5)).toBe(false);
    expect(hasFireworks(null)).toBe(false);
    expect(hasFireworks(undefined)).toBe(false);
  });

  it("scales firework intensity and duration with tier prestige", () => {
    const getCelebrationConfig = (tier?: number | null) => {
      const hasFireworks = typeof tier === "number" && tier >= 1 && tier <= 3;
      const salvoCount = tier === 1 ? 14 : tier === 2 ? 8 : tier === 3 ? 4 : 0;
      const sparksPerBurst = tier === 1 ? 90 : tier === 2 ? 65 : tier === 3 ? 45 : 0;
      const durationMs = tier === 1 ? 8200 : tier === 2 ? 7000 : 5800;

      return { hasFireworks, salvoCount, sparksPerBurst, durationMs };
    };

    const tier1 = getCelebrationConfig(1);
    expect(tier1.hasFireworks).toBe(true);
    expect(tier1.salvoCount).toBe(14);
    expect(tier1.sparksPerBurst).toBe(90);
    expect(tier1.durationMs).toBe(8200);

    const tier2 = getCelebrationConfig(2);
    expect(tier2.hasFireworks).toBe(true);
    expect(tier2.salvoCount).toBe(8);
    expect(tier2.sparksPerBurst).toBe(65);

    const tier3 = getCelebrationConfig(3);
    expect(tier3.hasFireworks).toBe(true);
    expect(tier3.salvoCount).toBe(4);
    expect(tier3.sparksPerBurst).toBe(45);

    const tier4 = getCelebrationConfig(4);
    expect(tier4.hasFireworks).toBe(false);
    expect(tier4.salvoCount).toBe(0);
  });
});

