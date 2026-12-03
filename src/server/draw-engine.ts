import { randomInt } from "node:crypto";
import { and, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { db } from "../lib/db";
import {
  auditLogs,
  coupons,
  drawSessions,
  draws,
  eventConfigs,
  events,
  prizes,
  prizeSlots,
  winners,
} from "../db/schema";
import {
  getHybridCategories,
  isHybridBlockStrategy,
} from "../features/events/draw-strategy";

export type EligibleCoupon = {
  id: string;
  eventId: string;
  couponNumber: string;
  normalizedNumber: string;
  blockKey: string | null;
  status: "ACTIVE" | "INACTIVE" | "DISQUALIFIED";
};

export type PrizeEligibilityRule = {
  blockKeys?: string[];
  couponNumbers?: string[];
} | null;

export type ResolvedPrizeSlot = {
  slotId: string;
  prizeId: string;
  eventId: string;
  slotNumber: number;
  prizeName: string;
  category: string | null;
  tier: number;
  drawOrder: number;
  quantity: number;
  strategy: "RANDOM" | "HYBRID";
  eligibilityRule: PrizeEligibilityRule;
};

export type RandomDrawResult = {
  drawId: string;
  sessionId: string;
  prizeId: string;
  prizeSlotId: string;
  couponId: string;
  couponNumber: string;
  sequenceNo: number;
  status: "SELECTED";
  strategy: "RANDOM" | "HYBRID";
  selectedBlock: string | null;
  poolSize: number;
  replayed: boolean;
};

export type DrawErrorCode =
  | "INVALID_REQUEST"
  | "SESSION_NOT_FOUND"
  | "EVENT_NOT_LOCKED"
  | "SESSION_NOT_OPEN"
  | "CONFIG_NOT_FOUND"
  | "PRIZE_SLOT_NOT_FOUND"
  | "PRIZE_NOT_ACTIVE"
  | "PRIZE_SLOT_ALREADY_DRAWN"
  | "INVALID_BLOCK_STRATEGY"
  | "INVALID_ELIGIBILITY_RULE"
  | "NO_ELIGIBLE_COUPONS"
  | "IDEMPOTENCY_CONFLICT"
  | "DRAW_NOT_FOUND"
  | "DRAW_STATE_CONFLICT"
  | "INVALID_REJECTION";

export class DrawEngineError extends Error {
  constructor(
    readonly code: DrawErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "DrawEngineError";
  }
}

export class NoEligibleCouponsError extends DrawEngineError {
  constructor() {
    super(
      "NO_ELIGIBLE_COUPONS",
      "Tidak ada kupon eligible untuk proses undian.",
    );
    this.name = "NoEligibleCouponsError";
  }
}

type SlotResolutionInput = {
  eventId: string;
  eventStrategy: "RANDOM" | "HYBRID";
  blockStrategy: unknown;
  slot: {
    id: string;
    prizeId: string;
    slotNumber: number;
  };
  prize: {
    id: string;
    eventId: string;
    name: string;
    category: string | null;
    tier: number;
    drawOrder: number;
    quantity: number;
    status: "ACTIVE" | "INACTIVE" | "COMPLETED";
    eligibilityRule: Record<string, unknown> | null;
  };
};

function parseEligibilityRule(
  rule: Record<string, unknown> | null,
): PrizeEligibilityRule {
  if (rule === null) {
    return null;
  }

  const allowedKeys = new Set(["blockKeys", "couponNumbers"]);
  if (Object.keys(rule).some((key) => !allowedKeys.has(key))) {
    throw new DrawEngineError(
      "INVALID_ELIGIBILITY_RULE",
      "Aturan eligibility hadiah berisi kriteria yang belum didukung.",
    );
  }

  const parseStringList = (key: string) => {
    const value = rule[key];
    if (value === undefined) {
      return undefined;
    }
    if (!Array.isArray(value)) {
      throw new DrawEngineError(
        "INVALID_ELIGIBILITY_RULE",
        `Kriteria ${key} pada aturan eligibility harus berupa daftar teks.`,
      );
    }
    const strings: string[] = [];
    for (const entry of value) {
      if (typeof entry !== "string" || !entry.trim()) {
        throw new DrawEngineError(
          "INVALID_ELIGIBILITY_RULE",
          `Kriteria ${key} pada aturan eligibility harus berupa daftar teks.`,
        );
      }
      strings.push(entry.trim());
    }
    return [
      ...new Set(
        strings.map((entry) =>
          key === "couponNumbers" ? entry.toLocaleUpperCase("en-US") : entry,
        ),
      ),
    ];
  };

  return {
    blockKeys: parseStringList("blockKeys"),
    couponNumbers: parseStringList("couponNumbers"),
  };
}

export function resolvePrizeSlot(
  input: SlotResolutionInput,
): ResolvedPrizeSlot {
  const { eventId, eventStrategy, slot, prize } = input;
  if (
    prize.id !== slot.prizeId ||
    prize.eventId !== eventId ||
    !Number.isInteger(slot.slotNumber) ||
    slot.slotNumber < 1 ||
    slot.slotNumber > prize.quantity
  ) {
    throw new DrawEngineError(
      "PRIZE_SLOT_NOT_FOUND",
      "Slot hadiah tidak cocok dengan acara atau konfigurasi hadiah.",
    );
  }

  const hybridCategories = getHybridCategories(input.blockStrategy);
  const prizeCategoryUpper = prize.category?.trim().toLocaleUpperCase("en-US");
  const isHybridCategoryPrize =
    Boolean(prizeCategoryUpper) &&
    hybridCategories.includes(prizeCategoryUpper!);
  const strategy =
    isHybridCategoryPrize && eventStrategy === "HYBRID" ? "HYBRID" : "RANDOM";
  if (prize.status !== "ACTIVE") {
    throw new DrawEngineError(
      "PRIZE_NOT_ACTIVE",
      "Hadiah pada slot ini tidak aktif.",
    );
  }

  if (strategy === "HYBRID" && !isHybridBlockStrategy(input.blockStrategy)) {
    throw new DrawEngineError(
      "INVALID_BLOCK_STRATEGY",
      "Kebijakan pemerataan blok Hybrid tidak valid.",
    );
  }

  return {
    slotId: slot.id,
    prizeId: prize.id,
    eventId,
    slotNumber: slot.slotNumber,
    prizeName: prize.name,
    category: prize.category,
    tier: prize.tier,
    drawOrder: prize.drawOrder,
    quantity: prize.quantity,
    strategy,
    eligibilityRule: parseEligibilityRule(prize.eligibilityRule),
  };
}

export function getLeastWinnerBlocks(
  eligibleCoupons: readonly EligibleCoupon[],
  blockWinnerCounts: ReadonlyMap<string, number>,
): Map<string, EligibleCoupon[]> {
  const couponsByBlock = new Map<string, EligibleCoupon[]>();
  for (const coupon of eligibleCoupons) {
    const blockKey = coupon.blockKey?.trim();
    if (!blockKey) {
      continue;
    }
    const normalizedBlockKey = blockKey.toLocaleUpperCase();
    const blockCoupons = couponsByBlock.get(normalizedBlockKey) ?? [];
    blockCoupons.push(coupon);
    couponsByBlock.set(normalizedBlockKey, blockCoupons);
  }
  if (couponsByBlock.size === 0) {
    throw new NoEligibleCouponsError();
  }

  const minimumWinnerCount = Math.min(
    ...[...couponsByBlock.keys()].map(
      (blockKey) => blockWinnerCounts.get(blockKey) ?? 0,
    ),
  );
  return new Map(
    [...couponsByBlock.entries()].filter(
      ([blockKey]) =>
        (blockWinnerCounts.get(blockKey) ?? 0) === minimumWinnerCount,
    ),
  );
}

export function selectHybridCoupon(
  eligibleCoupons: readonly EligibleCoupon[],
  blockWinnerCounts: ReadonlyMap<string, number>,
): { coupon: EligibleCoupon; blockKey: string } {
  const candidateBlocks = getLeastWinnerBlocks(
    eligibleCoupons,
    blockWinnerCounts,
  );
  const blockKeys = [...candidateBlocks.keys()];
  const blockKey = blockKeys[randomInt(blockKeys.length)];
  const blockCoupons = candidateBlocks.get(blockKey);
  if (!blockCoupons) {
    throw new NoEligibleCouponsError();
  }
  return {
    coupon: selectRandomCoupon(blockCoupons),
    blockKey,
  };
}

export function countWinnersByBlock(
  winners: readonly { blockKey: string | null }[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const winner of winners) {
    const blockKey = winner.blockKey?.trim();
    if (!blockKey) {
      continue;
    }
    const normalizedBlockKey = blockKey.toLocaleUpperCase();
    counts.set(normalizedBlockKey, (counts.get(normalizedBlockKey) ?? 0) + 1);
  }
  return counts;
}

export function buildEligiblePool(
  availableCoupons: readonly EligibleCoupon[],
  options: {
    eventId: string;
    allowRepeatWinner: boolean;
    confirmedWinnerCouponIds?: ReadonlySet<string>;
    reservedCouponIds?: ReadonlySet<string>;
    eligibilityRule?: PrizeEligibilityRule;
  },
): EligibleCoupon[] {
  const blockKeys = options.eligibilityRule?.blockKeys?.map((key) =>
    key.toLocaleUpperCase(),
  );
  const couponNumbers = options.eligibilityRule?.couponNumbers;

  return availableCoupons.filter((coupon) => {
    if (coupon.eventId !== options.eventId || coupon.status !== "ACTIVE") {
      return false;
    }
    if (options.reservedCouponIds?.has(coupon.id)) {
      return false;
    }
    if (
      !options.allowRepeatWinner &&
      options.confirmedWinnerCouponIds?.has(coupon.id)
    ) {
      return false;
    }
    if (
      blockKeys &&
      (!coupon.blockKey ||
        !blockKeys.includes(coupon.blockKey.toLocaleUpperCase()))
    ) {
      return false;
    }
    if (couponNumbers && !couponNumbers.includes(coupon.normalizedNumber)) {
      return false;
    }
    return true;
  });
}

export function selectRandomCoupon(
  eligibleCoupons: readonly EligibleCoupon[],
): EligibleCoupon {
  if (eligibleCoupons.length === 0) {
    throw new NoEligibleCouponsError();
  }

  return eligibleCoupons[randomInt(eligibleCoupons.length)];
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

type ExecuteRandomDrawInput = {
  sessionId: string;
  prizeSlotId: string;
  idempotencyKey: string;
  actorId: string;
};

type DrawLifecycleInput = {
  drawId: string;
  actorId: string;
};

type RejectDrawInput = DrawLifecycleInput & {
  reasonCode: string;
  reasonNote: string;
};

type DrawLifecycleResult = {
  drawId: string;
  status: "CONFIRMED" | "REJECTED" | "FINALIZED";
  winnerId?: string;
};

function validateDrawInput(input: ExecuteRandomDrawInput) {
  const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  if (
    !uuidPattern.test(input.sessionId) ||
    !uuidPattern.test(input.prizeSlotId) ||
    !uuidPattern.test(input.actorId) ||
    input.idempotencyKey.length < 1 ||
    input.idempotencyKey.length > 128 ||
    input.idempotencyKey.trim() !== input.idempotencyKey
  ) {
    throw new DrawEngineError(
      "INVALID_REQUEST",
      "ID sesi, slot, pengguna, atau idempotency key tidak valid.",
    );
  }
}

function validateLifecycleInput(input: DrawLifecycleInput) {
  const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  if (!uuidPattern.test(input.drawId) || !uuidPattern.test(input.actorId)) {
    throw new DrawEngineError(
      "INVALID_REQUEST",
      "ID hasil undian atau pengguna tidak valid.",
    );
  }
}

async function lockLifecycleDraw(tx: Transaction, input: DrawLifecycleInput) {
  validateLifecycleInput(input);

  const [reference] = await tx
    .select({
      sessionId: drawSessions.id,
      eventId: drawSessions.eventId,
    })
    .from(draws)
    .innerJoin(drawSessions, eq(draws.sessionId, drawSessions.id))
    .where(eq(draws.id, input.drawId))
    .limit(1);
  if (!reference) {
    throw new DrawEngineError(
      "DRAW_NOT_FOUND",
      "Hasil undian tidak ditemukan.",
    );
  }

  const [event] = await tx
    .select({ id: events.id, status: events.status })
    .from(events)
    .where(eq(events.id, reference.eventId))
    .for("update")
    .limit(1);
  if (!event || (event.status !== "LOCKED" && event.status !== "RUNNING")) {
    throw new DrawEngineError(
      "EVENT_NOT_LOCKED",
      "Acara tidak dalam kondisi yang mengizinkan perubahan hasil undian.",
    );
  }

  const [session] = await tx
    .select({ id: drawSessions.id, status: drawSessions.status })
    .from(drawSessions)
    .where(eq(drawSessions.id, reference.sessionId))
    .for("update")
    .limit(1);
  if (!session) {
    throw new DrawEngineError(
      "SESSION_NOT_FOUND",
      "Sesi undian tidak ditemukan.",
    );
  }
  if (session.status !== "OPEN") {
    throw new DrawEngineError("SESSION_NOT_OPEN", "Sesi undian tidak terbuka.");
  }

  const [draw] = await tx
    .select()
    .from(draws)
    .where(eq(draws.id, input.drawId))
    .for("update")
    .limit(1);
  if (!draw) {
    throw new DrawEngineError(
      "DRAW_NOT_FOUND",
      "Hasil undian tidak ditemukan.",
    );
  }

  return { eventId: event.id, draw };
}

export async function confirmDrawInTransaction(
  tx: Transaction,
  input: DrawLifecycleInput,
): Promise<DrawLifecycleResult> {
  const { eventId, draw } = await lockLifecycleDraw(tx, input);
  if (draw.status !== "SELECTED") {
    throw new DrawEngineError(
      "DRAW_STATE_CONFLICT",
      "Hanya hasil berstatus SELECTED yang dapat dikonfirmasi.",
    );
  }

  const now = new Date();
  await tx
    .update(draws)
    .set({ status: "CONFIRMED", confirmedAt: now })
    .where(eq(draws.id, draw.id));
  await tx.insert(auditLogs).values({
    eventId,
    actorId: input.actorId,
    action: "DRAW_CONFIRMED",
    entityType: "draw",
    entityId: draw.id,
    beforeJson: { status: draw.status },
    afterJson: { status: "CONFIRMED", couponId: draw.couponId },
  });

  return { drawId: draw.id, status: "CONFIRMED" };
}

export async function rejectDrawInTransaction(
  tx: Transaction,
  input: RejectDrawInput,
): Promise<DrawLifecycleResult> {
  const reasonCode = input.reasonCode.trim().toLocaleUpperCase("en-US");
  const reasonNote = input.reasonNote.trim();
  if (
    !/^[A-Z0-9_]{1,64}$/.test(reasonCode) ||
    reasonNote.length < 1 ||
    reasonNote.length > 1000
  ) {
    throw new DrawEngineError(
      "INVALID_REJECTION",
      "Kode dan catatan penolakan harus valid.",
    );
  }

  const { eventId, draw } = await lockLifecycleDraw(tx, input);
  if (draw.status !== "SELECTED") {
    throw new DrawEngineError(
      "DRAW_STATE_CONFLICT",
      "Hanya hasil berstatus SELECTED yang dapat ditolak.",
    );
  }

  await tx
    .update(draws)
    .set({
      status: "REJECTED",
      rejectionCode: reasonCode,
      rejectionReason: reasonNote,
    })
    .where(eq(draws.id, draw.id));
  await tx.insert(auditLogs).values({
    eventId,
    actorId: input.actorId,
    action: "DRAW_REJECTED",
    entityType: "draw",
    entityId: draw.id,
    reason: reasonNote,
    beforeJson: { status: draw.status },
    afterJson: {
      status: "REJECTED",
      reasonCode,
      reasonNote,
      drawId: draw.id,
      couponId: draw.couponId,
      prizeSlotId: draw.prizeSlotId,
    },
  });

  return { drawId: draw.id, status: "REJECTED" };
}

export async function finalizeDrawInTransaction(
  tx: Transaction,
  input: DrawLifecycleInput,
): Promise<DrawLifecycleResult> {
  const { eventId, draw } = await lockLifecycleDraw(tx, input);
  if (draw.status !== "CONFIRMED" || !draw.couponId) {
    throw new DrawEngineError(
      "DRAW_STATE_CONFLICT",
      "Hanya hasil berstatus CONFIRMED dengan kupon yang dapat difinalisasi.",
    );
  }

  const now = new Date();
  const [winner] = await tx
    .insert(winners)
    .values({
      eventId,
      drawId: draw.id,
      couponId: draw.couponId,
      prizeId: draw.prizeId,
      status: "CONFIRMED",
    })
    .returning({ id: winners.id });
  if (!winner) {
    throw new DrawEngineError(
      "DRAW_STATE_CONFLICT",
      "Pemenang tidak dapat dibuat untuk hasil undian ini.",
    );
  }

  await tx
    .update(draws)
    .set({ status: "FINALIZED", finalizedAt: now })
    .where(eq(draws.id, draw.id));
  await tx.insert(auditLogs).values({
    eventId,
    actorId: input.actorId,
    action: "WINNER_FINALIZED",
    entityType: "winner",
    entityId: winner.id,
    beforeJson: { drawStatus: draw.status },
    afterJson: {
      drawId: draw.id,
      drawStatus: "FINALIZED",
      winnerId: winner.id,
      couponId: draw.couponId,
      prizeId: draw.prizeId,
      prizeSlotId: draw.prizeSlotId,
    },
  });

  return { drawId: draw.id, status: "FINALIZED", winnerId: winner.id };
}

export async function confirmDraw(
  input: DrawLifecycleInput,
): Promise<DrawLifecycleResult> {
  const { db } = await import("../lib/db");
  return db.transaction((tx) => confirmDrawInTransaction(tx, input));
}

export async function rejectDraw(
  input: RejectDrawInput,
): Promise<DrawLifecycleResult> {
  const { db } = await import("../lib/db");
  return db.transaction((tx) => rejectDrawInTransaction(tx, input));
}

export async function finalizeDraw(
  input: DrawLifecycleInput,
): Promise<DrawLifecycleResult> {
  const { db } = await import("../lib/db");
  return db.transaction((tx) => finalizeDrawInTransaction(tx, input));
}

async function findIdempotentDraw(
  tx: Transaction,
  input: ExecuteRandomDrawInput,
): Promise<RandomDrawResult | null> {
  const [existing] = await tx
    .select({
      drawId: draws.id,
      sessionId: draws.sessionId,
      prizeId: draws.prizeId,
      prizeSlotId: draws.prizeSlotId,
      couponId: draws.couponId,
      couponNumber: coupons.couponNumber,
      sequenceNo: draws.sequenceNo,
      status: draws.status,
      strategy: draws.strategy,
      poolSize: draws.poolSize,
      policySnapshot: draws.policySnapshot,
    })
    .from(draws)
    .leftJoin(coupons, eq(draws.couponId, coupons.id))
    .where(eq(draws.idempotencyKey, input.idempotencyKey))
    .limit(1);
  if (!existing) {
    return null;
  }
  if (
    existing.sessionId !== input.sessionId ||
    existing.prizeSlotId !== input.prizeSlotId
  ) {
    throw new DrawEngineError(
      "IDEMPOTENCY_CONFLICT",
      "Idempotency key sudah digunakan untuk permintaan undian lain.",
    );
  }
  if (
    !existing.prizeSlotId ||
    !existing.couponId ||
    !existing.couponNumber ||
    existing.status !== "SELECTED" ||
    (existing.strategy !== "RANDOM" && existing.strategy !== "HYBRID")
  ) {
    throw new DrawEngineError(
      "IDEMPOTENCY_CONFLICT",
      "Permintaan sebelumnya tidak memiliki hasil RANDOM yang dapat diputar ulang.",
    );
  }

  return {
    drawId: existing.drawId,
    sessionId: existing.sessionId,
    prizeId: existing.prizeId,
    prizeSlotId: existing.prizeSlotId,
    couponId: existing.couponId,
    couponNumber: existing.couponNumber,
    sequenceNo: existing.sequenceNo,
    status: "SELECTED",
    strategy: existing.strategy,
    selectedBlock:
      typeof existing.policySnapshot.selectedBlock === "string"
        ? existing.policySnapshot.selectedBlock
        : null,
    poolSize: existing.poolSize,
    replayed: true,
  };
}

export async function executeDrawInTransaction(
  tx: Transaction,
  input: ExecuteRandomDrawInput,
): Promise<RandomDrawResult> {
  validateDrawInput(input);

  const [sessionReference] = await tx
    .select({ eventId: drawSessions.eventId })
    .from(drawSessions)
    .where(eq(drawSessions.id, input.sessionId))
    .limit(1);
  if (!sessionReference) {
    throw new DrawEngineError(
      "SESSION_NOT_FOUND",
      "Sesi undian tidak ditemukan.",
    );
  }

  await tx
    .select({ id: events.id })
    .from(events)
    .where(eq(events.id, sessionReference.eventId))
    .for("update")
    .limit(1);

  const priorResult = await findIdempotentDraw(tx, input);
  if (priorResult) {
    return priorResult;
  }

  const [session] = await tx
    .select()
    .from(drawSessions)
    .where(
      and(
        eq(drawSessions.id, input.sessionId),
        eq(drawSessions.eventId, sessionReference.eventId),
      ),
    )
    .for("update")
    .limit(1);
  if (!session) {
    throw new DrawEngineError(
      "SESSION_NOT_FOUND",
      "Sesi undian tidak ditemukan.",
    );
  }
  if (session.status !== "OPEN") {
    throw new DrawEngineError("SESSION_NOT_OPEN", "Sesi undian tidak terbuka.");
  }

  const [event] = await tx
    .select()
    .from(events)
    .where(eq(events.id, session.eventId))
    .limit(1);
  if (!event || (event.status !== "LOCKED" && event.status !== "RUNNING")) {
    throw new DrawEngineError(
      "EVENT_NOT_LOCKED",
      "Acara harus dikunci sebelum undian dapat dijalankan.",
    );
  }

  const [config] = await tx
    .select()
    .from(eventConfigs)
    .where(eq(eventConfigs.eventId, event.id))
    .limit(1);
  if (!config) {
    throw new DrawEngineError(
      "CONFIG_NOT_FOUND",
      "Snapshot konfigurasi undian tidak tersedia.",
    );
  }

  const [resolvedRows] = await tx
    .select({
      slotId: prizeSlots.id,
      prizeId: prizes.id,
      slotNumber: prizeSlots.slotNumber,
      eventId: prizes.eventId,
      prizeName: prizes.name,
      category: prizes.category,
      tier: prizes.tier,
      drawOrder: prizes.drawOrder,
      quantity: prizes.quantity,
      prizeStatus: prizes.status,
      eligibilityRule: prizes.eligibilityRule,
    })
    .from(prizeSlots)
    .innerJoin(prizes, eq(prizeSlots.prizeId, prizes.id))
    .where(eq(prizeSlots.id, input.prizeSlotId))
    .for("update")
    .limit(1);
  if (!resolvedRows) {
    throw new DrawEngineError(
      "PRIZE_SLOT_NOT_FOUND",
      "Slot hadiah tidak ditemukan.",
    );
  }

  const resolvedSlot = resolvePrizeSlot({
    eventId: event.id,
    eventStrategy: config.drawStrategy,
    blockStrategy: config.blockStrategy,
    slot: {
      id: resolvedRows.slotId,
      prizeId: resolvedRows.prizeId,
      slotNumber: resolvedRows.slotNumber,
    },
    prize: {
      id: resolvedRows.prizeId,
      eventId: resolvedRows.eventId,
      name: resolvedRows.prizeName,
      category: resolvedRows.category,
      tier: resolvedRows.tier,
      drawOrder: resolvedRows.drawOrder,
      quantity: resolvedRows.quantity,
      status: resolvedRows.prizeStatus,
      eligibilityRule: resolvedRows.eligibilityRule,
    },
  });

  const [slotUse] = await tx
    .select({ id: draws.id })
    .from(draws)
    .leftJoin(winners, eq(winners.drawId, draws.id))
    .where(
      and(
        eq(draws.prizeSlotId, resolvedSlot.slotId),
        or(
          inArray(draws.status, ["REQUESTED", "SELECTED", "CONFIRMED"]),
          and(
            eq(draws.status, "FINALIZED"),
            or(isNull(winners.id), eq(winners.status, "CONFIRMED")),
          ),
        ),
      ),
    )
    .limit(1);
  if (slotUse) {
    throw new DrawEngineError(
      "PRIZE_SLOT_ALREADY_DRAWN",
      "Slot hadiah ini sudah memiliki hasil undian.",
    );
  }

  const couponRows = await tx
    .select({
      id: coupons.id,
      eventId: coupons.eventId,
      couponNumber: coupons.couponNumber,
      normalizedNumber: coupons.normalizedNumber,
      blockKey: coupons.blockKey,
      status: coupons.status,
    })
    .from(coupons)
    .where(and(eq(coupons.eventId, event.id), eq(coupons.status, "ACTIVE")));
  const confirmedWinnerRows = config.allowRepeatWinner
    ? []
    : await tx
        .select({ couponId: winners.couponId })
        .from(winners)
        .where(
          and(eq(winners.eventId, event.id), eq(winners.status, "CONFIRMED")),
        );
  const reservedDrawRows = await tx
    .select({ couponId: draws.couponId })
    .from(draws)
    .innerJoin(drawSessions, eq(draws.sessionId, drawSessions.id))
    .where(
      and(
        eq(drawSessions.eventId, event.id),
        inArray(draws.status, ["REQUESTED", "SELECTED", "CONFIRMED"]),
        isNotNull(draws.couponId),
      ),
    );
  const rejectedSlotCouponRows = await tx
    .select({ couponId: draws.couponId })
    .from(draws)
    .leftJoin(winners, eq(winners.drawId, draws.id))
    .where(
      and(
        eq(draws.prizeSlotId, resolvedSlot.slotId),
        isNotNull(draws.couponId),
        or(
          eq(draws.status, "REJECTED"),
          and(eq(draws.status, "FINALIZED"), eq(winners.status, "VOID")),
        ),
      ),
    );

  const eligibleCoupons = buildEligiblePool(couponRows, {
    eventId: event.id,
    allowRepeatWinner: config.allowRepeatWinner,
    confirmedWinnerCouponIds: new Set(
      confirmedWinnerRows.map(({ couponId }) => couponId),
    ),
    reservedCouponIds: new Set([
      ...reservedDrawRows.flatMap(({ couponId }) =>
        couponId ? [couponId] : [],
      ),
      ...rejectedSlotCouponRows.flatMap(({ couponId }) =>
        couponId ? [couponId] : [],
      ),
    ]),
    eligibilityRule: resolvedSlot.eligibilityRule,
  });
  let selectedCoupon: EligibleCoupon;
  let selectedBlock: string | null = null;
  let selectedBlockPoolSize = eligibleCoupons.length;
  let blockWinnerCounts = new Map<string, number>();
  if (resolvedSlot.strategy === "HYBRID") {
    const hybridCategories = getHybridCategories(config.blockStrategy);
    const hiburanWinnerRows = await tx
      .select({ blockKey: coupons.blockKey })
      .from(winners)
      .innerJoin(prizes, eq(winners.prizeId, prizes.id))
      .innerJoin(coupons, eq(winners.couponId, coupons.id))
      .where(
        and(
          eq(winners.eventId, event.id),
          eq(winners.status, "CONFIRMED"),
          sql`upper(btrim(${prizes.category})) in (${sql.join(
            hybridCategories.map((cat) => sql`${cat}`),
            sql`, `,
          )})`,
        ),
      );
    blockWinnerCounts = countWinnersByBlock(hiburanWinnerRows);
    const hybridSelection = selectHybridCoupon(
      eligibleCoupons,
      blockWinnerCounts,
    );
    selectedCoupon = hybridSelection.coupon;
    selectedBlock = hybridSelection.blockKey;
    selectedBlockPoolSize = eligibleCoupons.filter(
      (coupon) => coupon.blockKey?.trim().toLocaleUpperCase() === selectedBlock,
    ).length;
  } else {
    selectedCoupon = selectRandomCoupon(eligibleCoupons);
  }

  const [sequenceRows] = await tx
    .select({
      maxSequence: sql<number>`coalesce(max(${draws.sequenceNo}), 0)`,
    })
    .from(draws)
    .where(eq(draws.sessionId, session.id));
  const sequenceNo = Number(sequenceRows?.maxSequence ?? 0) + 1;
  const requestedAt = new Date();
  const policySnapshot = {
    eventId: event.id,
    eventStatus: event.status,
    eventConfig: {
      configVersion: config.configVersion,
      allowRepeatWinner: config.allowRepeatWinner,
      drawStrategy: config.drawStrategy,
      blockStrategy: config.blockStrategy,
      couponFormat: config.couponFormat,
    },
    prize: {
      id: resolvedSlot.prizeId,
      name: resolvedSlot.prizeName,
      category: resolvedSlot.category,
      tier: resolvedSlot.tier,
      drawOrder: resolvedSlot.drawOrder,
      eligibilityRule: resolvedSlot.eligibilityRule,
    },
    prizeSlot: {
      id: resolvedSlot.slotId,
      number: resolvedSlot.slotNumber,
      quantity: resolvedSlot.quantity,
    },
    eligiblePoolSize: eligibleCoupons.length,
    selectedBlock,
    selectedBlockPoolSize,
    blockWinnerCounts:
      resolvedSlot.strategy === "HYBRID"
        ? Object.fromEntries(blockWinnerCounts)
        : null,
  };
  const [createdDraw] = await tx
    .insert(draws)
    .values({
      sessionId: session.id,
      prizeId: resolvedSlot.prizeId,
      prizeSlotId: resolvedSlot.slotId,
      couponId: selectedCoupon.id,
      sequenceNo,
      status: "SELECTED",
      strategy: resolvedSlot.strategy,
      policySnapshot,
      poolSize: eligibleCoupons.length,
      idempotencyKey: input.idempotencyKey,
      requestedBy: input.actorId,
      requestedAt,
      selectedAt: requestedAt,
    })
    .onConflictDoNothing({ target: draws.idempotencyKey })
    .returning({ id: draws.id });

  if (!createdDraw) {
    const replay = await findIdempotentDraw(tx, input);
    if (replay) {
      return replay;
    }
    throw new DrawEngineError(
      "IDEMPOTENCY_CONFLICT",
      "Idempotency key sudah digunakan untuk permintaan undian lain.",
    );
  }

  await tx.insert(auditLogs).values({
    eventId: event.id,
    actorId: input.actorId,
    action: "DRAW_SELECTED",
    entityType: "draw",
    entityId: createdDraw.id,
    afterJson: {
      sessionId: session.id,
      prizeId: resolvedSlot.prizeId,
      prizeSlotId: resolvedSlot.slotId,
      slotNumber: resolvedSlot.slotNumber,
      couponId: selectedCoupon.id,
      couponNumber: selectedCoupon.couponNumber,
      strategy: resolvedSlot.strategy,
      selectedBlock,
      poolSize: eligibleCoupons.length,
      sequenceNo,
      policySnapshot,
    },
  });

  return {
    drawId: createdDraw.id,
    sessionId: session.id,
    prizeId: resolvedSlot.prizeId,
    prizeSlotId: resolvedSlot.slotId,
    couponId: selectedCoupon.id,
    couponNumber: selectedCoupon.couponNumber,
    sequenceNo,
    status: "SELECTED",
    strategy: resolvedSlot.strategy,
    selectedBlock,
    poolSize: eligibleCoupons.length,
    replayed: false,
  };
}

export async function executeDraw(
  input: ExecuteRandomDrawInput,
): Promise<RandomDrawResult> {
  const { db } = await import("../lib/db");
  return db.transaction((tx) => executeDrawInTransaction(tx, input));
}

export async function executeRandomDrawInTransaction(
  tx: Transaction,
  input: ExecuteRandomDrawInput,
): Promise<RandomDrawResult> {
  return executeDrawInTransaction(tx, input);
}

export async function executeRandomDraw(
  input: ExecuteRandomDrawInput,
): Promise<RandomDrawResult> {
  return executeDraw(input);
}
