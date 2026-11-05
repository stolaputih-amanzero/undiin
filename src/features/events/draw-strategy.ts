export const HYBRID_BLOCK_STRATEGY = {
  mode: "BALANCED_BLOCK",
  blockSource: "coupon.block_key",
  selectionRule: "LEAST_WINNERS_THEN_RANDOM_BLOCK",
  excludeEmptyBlocks: true,
  scope: {
    type: "PRIZE_CATEGORY",
    category: "HIBURAN",
  },
} as const;

export type DrawStrategy = "RANDOM" | "HYBRID";

export function isHybridBlockStrategy(
  value: unknown,
): value is typeof HYBRID_BLOCK_STRATEGY {
  if (!value || typeof value !== "object") {
    return false;
  }

  const strategy = value as Record<string, unknown>;
  const scope = strategy.scope;

  return (
    strategy.mode === HYBRID_BLOCK_STRATEGY.mode &&
    strategy.blockSource === HYBRID_BLOCK_STRATEGY.blockSource &&
    strategy.selectionRule === HYBRID_BLOCK_STRATEGY.selectionRule &&
    strategy.excludeEmptyBlocks === true &&
    scope !== null &&
    typeof scope === "object" &&
    "type" in scope &&
    "category" in scope &&
    scope.type === "PRIZE_CATEGORY" &&
    scope.category === "HIBURAN"
  );
}
