import { and, eq, inArray, ne } from "drizzle-orm";
import { coupons, eventConfigs, prizes } from "@/db/schema";
import type { db } from "@/lib/db";
import { getHybridCategories } from "@/features/events/draw-strategy";
import { computeBalancedBlockAssignments } from "./block-distribution";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function isAutoSyncBlocksEnabled(blockStrategy: unknown): boolean {
  if (!blockStrategy || typeof blockStrategy !== "object") return false;
  return (blockStrategy as Record<string, unknown>).autoSyncBlocks === true;
}

export function getAutoSyncTargetBlockCount(blockStrategy: unknown): number | null {
  if (!blockStrategy || typeof blockStrategy !== "object") return null;
  const val = (blockStrategy as Record<string, unknown>).autoBlockCount;
  return typeof val === "number" && Number.isInteger(val) && val >= 1
    ? val
    : null;
}

/**
 * Re-distributes all ACTIVE coupons evenly across K blocks inside an active
 * transaction when `autoSyncBlocks` is enabled on the event config.
 * Automatically clears `blockKey` on INACTIVE/DISQUALIFIED coupons.
 */
export async function rebalanceEventBlocksIfAutoSync(
  tx: Transaction,
  eventId: string,
): Promise<{
  synced: boolean;
  blockCount: number;
  activeCount: number;
} | null> {
  const [config] = await tx
    .select({
      id: eventConfigs.id,
      blockStrategy: eventConfigs.blockStrategy,
    })
    .from(eventConfigs)
    .where(eq(eventConfigs.eventId, eventId))
    .limit(1);

  if (!config || !isAutoSyncBlocksEnabled(config.blockStrategy)) {
    return null;
  }

  const [prizeRows, allCoupons] = await Promise.all([
    tx
      .select({ category: prizes.category, quantity: prizes.quantity })
      .from(prizes)
      .where(eq(prizes.eventId, eventId)),
    tx
      .select({
        id: coupons.id,
        couponNumber: coupons.couponNumber,
        normalizedNumber: coupons.normalizedNumber,
        status: coupons.status,
        blockKey: coupons.blockKey,
      })
      .from(coupons)
      .where(eq(coupons.eventId, eventId)),
  ]);

  const activeCoupons = allCoupons.filter((c) => c.status === "ACTIVE");
  const now = new Date();

  // Always keep non-active coupons out of blocks
  if (allCoupons.length > activeCoupons.length) {
    await tx
      .update(coupons)
      .set({ blockKey: null, updatedAt: now })
      .where(and(eq(coupons.eventId, eventId), ne(coupons.status, "ACTIVE")));
  }

  if (activeCoupons.length === 0) {
    return { synced: true, blockCount: 0, activeCount: 0 };
  }

  const hybridCategories = new Set(getHybridCategories(config.blockStrategy));
  const hybridPrizeSlots = prizeRows.reduce((sum, prize) => {
    const normalized = (prize.category ?? "").trim().toLocaleUpperCase("en-US");
    return hybridCategories.has(normalized) ? sum + prize.quantity : sum;
  }, 0);

  const manualTarget = getAutoSyncTargetBlockCount(config.blockStrategy);
  const rawTarget = hybridPrizeSlots > 0 ? hybridPrizeSlots : (manualTarget ?? 0);
  if (rawTarget < 1) {
    return { synced: false, blockCount: 0, activeCount: activeCoupons.length };
  }

  const targetBlockCount = Math.min(rawTarget, activeCoupons.length);
  const distribution = computeBalancedBlockAssignments(
    activeCoupons,
    targetBlockCount,
  );

  const idsByBlock = new Map<string, string[]>();
  for (const item of distribution.assignments) {
    const list = idsByBlock.get(item.blockKey) ?? [];
    list.push(item.id);
    idsByBlock.set(item.blockKey, list);
  }

  for (const [blockKey, ids] of idsByBlock.entries()) {
    for (let offset = 0; offset < ids.length; offset += 500) {
      const batch = ids.slice(offset, offset + 500);
      await tx
        .update(coupons)
        .set({ blockKey, updatedAt: now })
        .where(and(eq(coupons.eventId, eventId), inArray(coupons.id, batch)));
    }
  }

  return {
    synced: true,
    blockCount: distribution.blockCount,
    activeCount: distribution.activeCount,
  };
}

