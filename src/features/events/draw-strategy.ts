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

export type HybridBlockStrategy = {
  mode: "BALANCED_BLOCK";
  blockSource: "coupon.block_key";
  selectionRule: "LEAST_WINNERS_THEN_RANDOM_BLOCK";
  excludeEmptyBlocks: true;
  scope: {
    type: "PRIZE_CATEGORY";
    category?: string;
    categories?: string[];
  };
};

export function normalizeHybridCategories(
  rawCategories: readonly string[],
): string[] {
  const cleaned = [
    ...new Set(
      rawCategories
        .map((c) => c.trim().toLocaleUpperCase("en-US"))
        .filter((c) => c.length > 0),
    ),
  ];
  return cleaned.length > 0 ? cleaned : ["HIBURAN"];
}

export function buildHybridBlockStrategy(
  categories: readonly string[],
): HybridBlockStrategy {
  const normalized = normalizeHybridCategories(categories);
  return {
    mode: "BALANCED_BLOCK",
    blockSource: "coupon.block_key",
    selectionRule: "LEAST_WINNERS_THEN_RANDOM_BLOCK",
    excludeEmptyBlocks: true,
    scope: {
      type: "PRIZE_CATEGORY",
      category: normalized[0],
      categories: normalized,
    },
  };
}

export function getHybridCategories(blockStrategy: unknown): string[] {
  if (!blockStrategy || typeof blockStrategy !== "object") {
    return ["HIBURAN"];
  }
  const scope = (blockStrategy as Record<string, unknown>).scope;
  if (!scope || typeof scope !== "object") {
    return ["HIBURAN"];
  }
  const scopeRecord = scope as Record<string, unknown>;
  if (Array.isArray(scopeRecord.categories)) {
    const valid = scopeRecord.categories.filter(
      (item): item is string => typeof item === "string" && item.trim().length > 0,
    );
    if (valid.length > 0) {
      return normalizeHybridCategories(valid);
    }
  }
  if (typeof scopeRecord.category === "string" && scopeRecord.category.trim()) {
    return normalizeHybridCategories([scopeRecord.category]);
  }
  return ["HIBURAN"];
}

export function isHybridBlockStrategy(
  value: unknown,
): value is HybridBlockStrategy {
  if (!value || typeof value !== "object") {
    return false;
  }

  const strategy = value as Record<string, unknown>;
  const scope = strategy.scope;

  if (
    strategy.mode !== HYBRID_BLOCK_STRATEGY.mode ||
    strategy.blockSource !== HYBRID_BLOCK_STRATEGY.blockSource ||
    strategy.selectionRule !== HYBRID_BLOCK_STRATEGY.selectionRule ||
    strategy.excludeEmptyBlocks !== true ||
    scope === null ||
    typeof scope !== "object"
  ) {
    return false;
  }

  const scopeRecord = scope as Record<string, unknown>;
  if (scopeRecord.type !== "PRIZE_CATEGORY") {
    return false;
  }

  const hasSingleCategory =
    typeof scopeRecord.category === "string" &&
    scopeRecord.category.trim().length > 0;
  const hasCategoriesArray =
    Array.isArray(scopeRecord.categories) &&
    scopeRecord.categories.some(
      (item) => typeof item === "string" && item.trim().length > 0,
    );

  return hasSingleCategory || hasCategoriesArray;
}
