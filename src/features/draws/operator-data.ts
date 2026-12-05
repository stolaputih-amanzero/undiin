import { randomBytes } from "node:crypto";
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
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
} from "../../db/schema";
import type { db } from "../../lib/db";
import {
  parseStageState,
  parseStageTheme,
  type StageDirectorState,
} from "../events/stage-theme";
import {
  buildEligiblePool,
  DrawEngineError,
  executeDrawInTransaction,
  resolvePrizeSlot,
} from "../../server/draw-engine";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type AvailablePrizeOption = {
  prizeId: string;
  prizeName: string;
  tier: number;
  drawOrder: number;
  imageUrl: string | null;
  description: string | null;
  category: string | null;
  remainingSlots: number;
  nextSlotId: string;
  nextSlotNumber: number;
  eligibleCount: number;
};

export type RecentOperatorWinner = {
  drawId: string;
  couponNumber: string;
  holderName: string | null;
  prizeName: string;
  prizeTier: number;
  blockKey: string | null;
  wonAt: string;
};

export type OperatorSnapshot = {
  event: {
    id: string;
    title: string;
    status: "LOCKED" | "RUNNING";
    presentationToken: string | null;
    stageState: StageDirectorState;
  };
  remainingSlots: number;
  availablePrizes: AvailablePrizeOption[];
  recentWinners: RecentOperatorWinner[];
  nextSlot: {
    id: string;
    number: number;
    prizeId?: string;
    prizeName: string;
    imageUrl: string | null;
    description: string | null;
    category: string | null;
    tier: number;
    strategy: "RANDOM" | "HYBRID";
    eligibleCount: number;
    blocks: string[];
  } | null;
  draw: {
    id: string;
    status: "SELECTED" | "CONFIRMED";
    couponNumber: string;
    holderName: string | null;
    prizeName: string;
    prizeImageUrl: string | null;
    prizeDescription: string | null;
    prizeTier: number;
    slotNumber: number;
    sequenceNo: number;
    strategy: "RANDOM" | "HYBRID";
    selectedBlock: string | null;
    poolSize: number;
    rejectionCode: string | null;
    rejectionReason: string | null;
  } | null;
};

async function findNextSlot(
  tx: Transaction,
  eventId: string,
  preferredPrizeId?: string,
) {
  const slots = await tx
    .select({
      slotId: prizeSlots.id,
      slotNumber: prizeSlots.slotNumber,
      prizeId: prizes.id,
      prizeName: prizes.name,
      imageUrl: prizes.imageUrl,
      description: prizes.description,
      category: prizes.category,
      tier: prizes.tier,
      drawOrder: prizes.drawOrder,
      quantity: prizes.quantity,
      prizeStatus: prizes.status,
      eligibilityRule: prizes.eligibilityRule,
    })
    .from(prizeSlots)
    .innerJoin(prizes, eq(prizeSlots.prizeId, prizes.id))
    .where(and(eq(prizes.eventId, eventId), eq(prizes.status, "ACTIVE")))
    .orderBy(asc(prizes.drawOrder), asc(prizeSlots.slotNumber));
  if (slots.length === 0) {
    return { slot: null, remainingSlots: 0, availablePrizes: [] };
  }

  const finalizedRows = await tx
    .select({ slotId: draws.prizeSlotId })
    .from(draws)
    .innerJoin(drawSessions, eq(draws.sessionId, drawSessions.id))
    .leftJoin(winners, eq(winners.drawId, draws.id))
    .where(
      and(
        eq(drawSessions.eventId, eventId),
        eq(draws.status, "FINALIZED"),
        isNotNull(draws.prizeSlotId),
        or(isNull(winners.id), eq(winners.status, "CONFIRMED")),
      ),
    );
  const finalizedSlotIds = new Set(
    finalizedRows.flatMap(({ slotId }) => (slotId ? [slotId] : [])),
  );

  const unfinalizedSlots = slots.filter(
    ({ slotId }) => !finalizedSlotIds.has(slotId),
  );

  // Group unfinalized slots by prize so operator can pick any prize to draw
  const prizeMap = new Map<
    string,
    {
      prizeId: string;
      prizeName: string;
      tier: number;
      drawOrder: number;
      imageUrl: string | null;
      description: string | null;
      category: string | null;
      remainingSlots: number;
      nextSlotId: string;
      nextSlotNumber: number;
      eligibleCount: number;
    }
  >();

  unfinalizedSlots.forEach((s) => {
    if (!prizeMap.has(s.prizeId)) {
      prizeMap.set(s.prizeId, {
        prizeId: s.prizeId,
        prizeName: s.prizeName,
        tier: s.tier,
        drawOrder: s.drawOrder,
        imageUrl: s.imageUrl,
        description: s.description,
        category: s.category,
        remainingSlots: 0,
        nextSlotId: s.slotId,
        nextSlotNumber: s.slotNumber,
        eligibleCount: 0,
      });
    }
    const item = prizeMap.get(s.prizeId)!;
    item.remainingSlots += 1;
  });

  const availablePrizes = Array.from(prizeMap.values());

  // Determine which slot to pick:
  // If operator preferred a specific prizeId, find first available slot of that prize
  let selectedSlot = unfinalizedSlots[0] ?? null;
  if (preferredPrizeId) {
    const match = unfinalizedSlots.find((s) => s.prizeId === preferredPrizeId);
    if (match) {
      selectedSlot = match;
    }
  }

  return {
    slot: selectedSlot,
    remainingSlots: unfinalizedSlots.length,
    availablePrizes,
  };
}

async function findEventActiveDraw(tx: Transaction, eventId: string) {
  const [row] = await tx
    .select({
      id: draws.id,
      status: draws.status,
      couponNumber: coupons.couponNumber,
      holderName: coupons.holderName,
      prizeName: prizes.name,
      prizeImageUrl: prizes.imageUrl,
      prizeDescription: prizes.description,
      prizeTier: prizes.tier,
      prizeId: prizes.id,
      prizeSlotId: draws.prizeSlotId,
      slotNumber: prizeSlots.slotNumber,
      sequenceNo: draws.sequenceNo,
      strategy: draws.strategy,
      policySnapshot: draws.policySnapshot,
      poolSize: draws.poolSize,
      rejectionCode: draws.rejectionCode,
      rejectionReason: draws.rejectionReason,
    })
    .from(draws)
    .innerJoin(drawSessions, eq(draws.sessionId, drawSessions.id))
    .innerJoin(coupons, eq(draws.couponId, coupons.id))
    .innerJoin(prizes, eq(draws.prizeId, prizes.id))
    .innerJoin(prizeSlots, eq(draws.prizeSlotId, prizeSlots.id))
    .where(
      and(
        eq(drawSessions.eventId, eventId),
        inArray(draws.status, ["SELECTED", "CONFIRMED"]),
      ),
    )
    .orderBy(desc(draws.sequenceNo))
    .limit(1);
  if (!row || (row.status !== "SELECTED" && row.status !== "CONFIRMED")) {
    return null;
  }
  const selectedBlock = row.policySnapshot?.selectedBlock;
  return {
    id: row.id,
    status: row.status,
    couponNumber: row.couponNumber,
    holderName: row.holderName,
    prizeName: row.prizeName,
    prizeImageUrl: row.prizeImageUrl,
    prizeDescription: row.prizeDescription,
    prizeTier: row.prizeTier,
    prizeId: row.prizeId,
    prizeSlotId: row.prizeSlotId,
    slotNumber: row.slotNumber,
    sequenceNo: row.sequenceNo,
    strategy: row.strategy,
    selectedBlock: typeof selectedBlock === "string" ? selectedBlock : null,
    poolSize: row.poolSize,
    rejectionCode: row.rejectionCode,
    rejectionReason: row.rejectionReason,
  };
}

async function getEligibleSummary(
  tx: Transaction,
  eventId: string,
  slot: NonNullable<Awaited<ReturnType<typeof findNextSlot>>["slot"]>,
) {
  const [config] = await tx
    .select()
    .from(eventConfigs)
    .where(eq(eventConfigs.eventId, eventId))
    .limit(1);
  if (!config) {
    throw new DrawEngineError(
      "CONFIG_NOT_FOUND",
      "Konfigurasi acara belum tersedia untuk pengundian.",
    );
  }

  const resolved = resolvePrizeSlot({
    eventId,
    eventStrategy: config.drawStrategy,
    blockStrategy: config.blockStrategy,
    slot: {
      id: slot.slotId,
      prizeId: slot.prizeId,
      slotNumber: slot.slotNumber,
    },
    prize: {
      id: slot.prizeId,
      eventId,
      name: slot.prizeName,
      category: slot.category,
      tier: slot.tier,
      drawOrder: slot.drawOrder,
      quantity: slot.quantity,
      status: slot.prizeStatus,
      eligibilityRule: slot.eligibilityRule,
    },
  });
  const blockKeys = resolved.eligibilityRule?.blockKeys;
  const couponNumbers = resolved.eligibilityRule?.couponNumbers;
  if (
    (blockKeys && blockKeys.length === 0) ||
    (couponNumbers && couponNumbers.length === 0)
  ) {
    return {
      strategy: resolved.strategy,
      eligibleCount: 0,
      blocks: [],
    };
  }

  const conditions: SQL[] = [
    eq(coupons.eventId, eventId),
    eq(coupons.status, "ACTIVE"),
    sql`not exists (
      select 1 from ${draws}
      inner join ${drawSessions} on ${draws.sessionId} = ${drawSessions.id}
      where ${drawSessions.eventId} = ${eventId}
        and ${draws.couponId} = ${coupons.id}
        and ${draws.status} in ('REQUESTED', 'SELECTED', 'CONFIRMED')
    )`,
    sql`not exists (
      select 1 from ${draws}
      left join ${winners} on ${winners.drawId} = ${draws.id}
      where ${draws.prizeSlotId} = ${slot.slotId}
        and ${draws.couponId} = ${coupons.id}
        and (
          ${draws.status} = 'REJECTED'
          or (${draws.status} = 'FINALIZED' and ${winners.status} = 'VOID')
        )
    )`,
  ];

  if (!config.allowRepeatWinner) {
    conditions.push(
      sql`not exists (
        select 1 from ${winners}
        where ${winners.eventId} = ${eventId}
          and ${winners.couponId} = ${coupons.id}
          and ${winners.status} = 'CONFIRMED'
      )`,
    );
  }

  if (blockKeys) {
    const upperKeys = blockKeys.map((key) => key.toLocaleUpperCase());
    conditions.push(
      sql`${coupons.blockKey} is not null and upper(${coupons.blockKey}) in (${sql.join(
        upperKeys.map((key) => sql`${key}`),
        sql`, `,
      )})`,
    );
  }

  if (couponNumbers) {
    conditions.push(inArray(coupons.normalizedNumber, couponNumbers));
  }

  const grouped = await tx
    .select({
      blockKey: sql<
        string | null
      >`nullif(upper(btrim(${coupons.blockKey})), '')`,
      total: count(),
    })
    .from(coupons)
    .where(and(...conditions))
    .groupBy(sql`nullif(upper(btrim(${coupons.blockKey})), '')`);

  const eligibleCount = grouped.reduce(
    (sum, row) => sum + Number(row.total),
    0,
  );
  const blocks = grouped
    .flatMap((row) => (row.blockKey ? [row.blockKey] : []))
    .sort();

  return {
    strategy: resolved.strategy,
    eligibleCount,
    blocks,
  };
}

export async function getOperatorSnapshot(
  eventId: string,
  preferredPrizeId?: string,
): Promise<OperatorSnapshot | null> {
  const { db } = await import("../../lib/db");
  return db.transaction(async (tx) => {
    const [event] = await tx
      .select({
        id: events.id,
        title: events.title,
        status: events.status,
        presentationToken: events.presentationToken,
        stageState: events.stageState,
      })
      .from(events)
      .where(eq(events.id, eventId))
      .limit(1);
    if (!event || (event.status !== "LOCKED" && event.status !== "RUNNING")) {
      return null;
    }

    const parsedStageState = parseStageState(event.stageState);

    let presentationToken = event.presentationToken;
    if (!presentationToken) {
      presentationToken = randomBytes(20).toString("base64url");
      await tx
        .update(events)
        .set({ presentationToken })
        .where(and(eq(events.id, event.id), isNull(events.presentationToken)));
    }

    const [activeDraw, recentWinnerRows] = await Promise.all([
      findEventActiveDraw(tx, eventId),
      tx
        .select({
          drawId: winners.drawId,
          couponNumber: coupons.couponNumber,
          holderName: coupons.holderName,
          prizeName: prizes.name,
          prizeTier: prizes.tier,
          blockKey: coupons.blockKey,
          wonAt: winners.createdAt,
        })
        .from(winners)
        .innerJoin(coupons, eq(coupons.id, winners.couponId))
        .innerJoin(prizes, eq(prizes.id, winners.prizeId))
        .where(
          and(eq(winners.eventId, eventId), eq(winners.status, "CONFIRMED")),
        )
        .orderBy(desc(winners.createdAt))
        .limit(5),
    ]);

    const recentWinners: RecentOperatorWinner[] = recentWinnerRows.map((w) => ({
      drawId: w.drawId,
      couponNumber: w.couponNumber,
      holderName: w.holderName,
      prizeName: w.prizeName,
      prizeTier: w.prizeTier,
      blockKey: w.blockKey,
      wonAt: w.wonAt.toISOString(),
    }));

    const { slot, remainingSlots, availablePrizes } = await findNextSlot(
      tx,
      eventId,
      activeDraw?.prizeId ?? preferredPrizeId,
    );
    if (!slot) {
      return {
        event: {
          id: event.id,
          title: event.title,
          status: event.status,
          presentationToken,
          stageState: parsedStageState,
        },
        remainingSlots,
        availablePrizes: [],
        recentWinners,
        nextSlot: null,
        draw: null,
      };
    }

    const summary = await getEligibleSummary(tx, eventId, slot);
    return {
      event: {
        id: event.id,
        title: event.title,
        status: event.status,
        presentationToken,
        stageState: parsedStageState,
      },
      remainingSlots,
      availablePrizes,
      recentWinners,
      nextSlot: {
        id: slot.slotId,
        number: slot.slotNumber,
        prizeId: slot.prizeId,
        prizeName: slot.prizeName,
        imageUrl: slot.imageUrl,
        description: slot.description,
        category: slot.category,
        tier: slot.tier,
        ...summary,
      },
      draw: activeDraw
        ? {
            id: activeDraw.id,
            status: activeDraw.status,
            couponNumber: activeDraw.couponNumber,
            holderName: activeDraw.holderName,
            prizeName: activeDraw.prizeName,
            prizeImageUrl: activeDraw.prizeImageUrl,
            prizeDescription: activeDraw.prizeDescription,
            prizeTier: activeDraw.prizeTier,
            slotNumber: activeDraw.slotNumber,
            sequenceNo: activeDraw.sequenceNo,
            strategy: activeDraw.strategy,
            selectedBlock: activeDraw.selectedBlock,
            poolSize: activeDraw.poolSize,
            rejectionCode: activeDraw.rejectionCode,
            rejectionReason: activeDraw.rejectionReason,
          }
        : null,
    };
  });
}

export async function startOperatorDraw(input: {
  eventId: string;
  actorId: string;
  idempotencyKey: string;
  prizeId?: string;
}): Promise<"STARTED" | "RESUMED" | "NO_MORE_SLOTS"> {
  const { db } = await import("../../lib/db");
  return db.transaction(async (tx) => {
    const [event] = await tx
      .select()
      .from(events)
      .where(eq(events.id, input.eventId))
      .for("update")
      .limit(1);
    if (!event || (event.status !== "LOCKED" && event.status !== "RUNNING")) {
      return "NO_MORE_SLOTS";
    }

    const [config] = await tx
      .select()
      .from(eventConfigs)
      .where(eq(eventConfigs.eventId, event.id))
      .limit(1);
    if (!config) {
      throw new DrawEngineError(
        "CONFIG_NOT_FOUND",
        "Konfigurasi acara belum tersedia untuk pengundian.",
      );
    }

    const existingDraw = await findEventActiveDraw(tx, event.id);
    if (existingDraw) {
      return "RESUMED";
    }

    const { slot } = await findNextSlot(tx, event.id, input.prizeId);
    if (!slot) {
      return "NO_MORE_SLOTS";
    }

    let [session] = await tx
      .select()
      .from(drawSessions)
      .where(
        and(
          eq(drawSessions.eventId, event.id),
          eq(drawSessions.status, "OPEN"),
        ),
      )
      .for("update")
      .limit(1);
    if (!session) {
      const [created] = await tx
        .insert(drawSessions)
        .values({
          eventId: event.id,
          status: "OPEN",
          startedBy: input.actorId,
          configSnapshot: {
            configVersion: config.configVersion,
            allowRepeatWinner: config.allowRepeatWinner,
            drawStrategy: config.drawStrategy,
            blockStrategy: config.blockStrategy,
          },
        })
        .returning();
      if (!created) {
        throw new Error("Unable to create draw session.");
      }
      session = created;
      await tx.insert(auditLogs).values({
        eventId: event.id,
        actorId: input.actorId,
        action: "DRAW_SESSION_OPENED",
        entityType: "draw_session",
        entityId: session.id,
        afterJson: {
          status: session.status,
          configSnapshot: session.configSnapshot,
        },
      });
    }

    if (event.status === "LOCKED") {
      await tx
        .update(events)
        .set({ status: "RUNNING", updatedAt: new Date() })
        .where(eq(events.id, event.id));
      await tx.insert(auditLogs).values({
        eventId: event.id,
        actorId: input.actorId,
        action: "EVENT_DRAW_STARTED",
        entityType: "event",
        entityId: event.id,
        beforeJson: { status: "LOCKED" },
        afterJson: { status: "RUNNING" },
      });
    }

    await executeDrawInTransaction(tx, {
      sessionId: session.id,
      prizeSlotId: slot.slotId,
      idempotencyKey: input.idempotencyKey,
      actorId: input.actorId,
    });
    return "STARTED";
  });
}

export async function getLatestFinalizedWinner(eventId: string) {
  const { db } = await import("../../lib/db");
  const [row] = await db
    .select({
      eventId: events.id,
      eventTitle: events.title,
      drawId: draws.id,
      couponNumber: coupons.couponNumber,
      holderName: coupons.holderName,
      prizeName: prizes.name,
      prizeImageUrl: prizes.imageUrl,
      prizeDescription: prizes.description,
      prizeTier: prizes.tier,
      winnerPhotoUrl: winners.photoUrl,
      finalizedAt: draws.finalizedAt,
    })
    .from(draws)
    .innerJoin(drawSessions, eq(draws.sessionId, drawSessions.id))
    .innerJoin(
      winners,
      and(eq(winners.drawId, draws.id), eq(winners.status, "CONFIRMED")),
    )
    .innerJoin(events, eq(drawSessions.eventId, events.id))
    .innerJoin(coupons, eq(draws.couponId, coupons.id))
    .innerJoin(prizes, eq(draws.prizeId, prizes.id))
    .where(and(eq(events.id, eventId), eq(draws.status, "FINALIZED")))
    .orderBy(desc(draws.finalizedAt))
    .limit(1);
  return row ?? null;
}

export async function getEventForPresentation(eventId: string) {
  const { db } = await import("../../lib/db");
  const [event] = await db
    .select({
      id: events.id,
      title: events.title,
      status: events.status,
      logoUrl: events.logoUrl,
      themeJson: events.themeJson,
      stageState: events.stageState,
    })
    .from(events)
    .where(
      and(
        eq(events.id, eventId),
        inArray(events.status, ["LOCKED", "RUNNING", "COMPLETED", "ARCHIVED"]),
      ),
    )
    .limit(1);
  if (!event) {
    return null;
  }

  const [
    [config],
    latestWinner,
    [latestDraw],
    finalizedWinners,
    stagePrizes,
    [couponCountRow],
  ] = await Promise.all([
    db
      .select({
        animationConfig: eventConfigs.animationConfig,
      })
      .from(eventConfigs)
      .where(eq(eventConfigs.eventId, eventId))
      .limit(1),
    getLatestFinalizedWinner(eventId),
    db
      .select({
        id: draws.id,
        status: draws.status,
        couponNumber: coupons.couponNumber,
        holderName: coupons.holderName,
        prizeName: prizes.name,
        prizeImageUrl: prizes.imageUrl,
        prizeDescription: prizes.description,
        prizeTier: prizes.tier,
        slotNumber: prizeSlots.slotNumber,
        sequenceNo: draws.sequenceNo,
        strategy: draws.strategy,
        selectedBlock: sql<
          string | null
        >`${draws.policySnapshot}->>'selectedBlock'`,
        poolSize: draws.poolSize,
      })
      .from(draws)
      .innerJoin(drawSessions, eq(draws.sessionId, drawSessions.id))
      .leftJoin(winners, eq(winners.drawId, draws.id))
      .leftJoin(coupons, eq(draws.couponId, coupons.id))
      .innerJoin(prizes, eq(draws.prizeId, prizes.id))
      .leftJoin(prizeSlots, eq(draws.prizeSlotId, prizeSlots.id))
      .where(
        and(
          eq(drawSessions.eventId, eventId),
          or(
            inArray(draws.status, ["SELECTED", "CONFIRMED", "REJECTED"]),
            and(
              eq(draws.status, "FINALIZED"),
              or(isNull(winners.id), eq(winners.status, "CONFIRMED")),
            ),
          ),
        ),
      )
      .orderBy(
        desc(sql`coalesce(${draws.finalizedAt}, ${draws.requestedAt})`),
        desc(draws.sequenceNo),
      )
      .limit(1),
    db
      .select({
        drawId: draws.id,
        sequenceNo: draws.sequenceNo,
        prizeId: prizes.id,
        prizeName: prizes.name,
        prizeTier: prizes.tier,
        prizeImageUrl: prizes.imageUrl,
        couponNumber: coupons.couponNumber,
        holderName: coupons.holderName,
        blockKey: coupons.blockKey,
        slotNumber: prizeSlots.slotNumber,
        finalizedAt: draws.finalizedAt,
      })
      .from(draws)
      .innerJoin(drawSessions, eq(draws.sessionId, drawSessions.id))
      .innerJoin(
        winners,
        and(eq(winners.drawId, draws.id), eq(winners.status, "CONFIRMED")),
      )
      .innerJoin(coupons, eq(draws.couponId, coupons.id))
      .innerJoin(prizes, eq(draws.prizeId, prizes.id))
      .innerJoin(prizeSlots, eq(draws.prizeSlotId, prizeSlots.id))
      .where(
        and(eq(drawSessions.eventId, eventId), eq(draws.status, "FINALIZED")),
      )
      .orderBy(asc(prizes.tier), asc(draws.sequenceNo)),
    db
      .select({
        id: prizes.id,
        name: prizes.name,
        category: prizes.category,
        tier: prizes.tier,
        quantity: prizes.quantity,
        imageUrl: prizes.imageUrl,
        description: prizes.description,
      })
      .from(prizes)
      .where(and(eq(prizes.eventId, eventId), eq(prizes.status, "ACTIVE")))
      .orderBy(asc(prizes.tier), asc(prizes.drawOrder)),
    db
      .select({ total: count() })
      .from(coupons)
      .where(and(eq(coupons.eventId, eventId), eq(coupons.status, "ACTIVE"))),
  ]);

  const rawAnimation = (config?.animationConfig ?? {}) as {
    soundEnabled?: boolean;
    confettiEnabled?: boolean;
    revealMode?: string;
    rollingAudioUrl?: string | null;
    lockAudioUrl?: string | null;
    fanfareAudioUrl?: string | null;
  };
  const animationConfig = {
    soundEnabled: rawAnimation.soundEnabled ?? true,
    confettiEnabled: rawAnimation.confettiEnabled ?? true,
    revealMode: rawAnimation.revealMode ?? "LEFT_TO_RIGHT",
    rollingAudioUrl:
      typeof rawAnimation.rollingAudioUrl === "string"
        ? rawAnimation.rollingAudioUrl
        : null,
    lockAudioUrl:
      typeof rawAnimation.lockAudioUrl === "string"
        ? rawAnimation.lockAudioUrl
        : null,
    fanfareAudioUrl:
      typeof rawAnimation.fanfareAudioUrl === "string"
        ? rawAnimation.fanfareAudioUrl
        : null,
  };

  return {
    event: {
      id: event.id,
      title: event.title,
      status: event.status,
      logoUrl: event.logoUrl,
      theme: parseStageTheme(event.themeJson),
      stageState: parseStageState(event.stageState),
    },
    latestWinner,
    latestDraw: latestDraw ?? null,
    finalizedWinners,
    stagePrizes,
    activeCouponCount: Number(couponCountRow?.total ?? 0),
    animationConfig,
  };
}

export type FinalizedWinnerItem = {
  drawId: string;
  sequenceNo: number;
  prizeId: string;
  prizeName: string;
  prizeTier: number;
  prizeImageUrl: string | null;
  couponNumber: string;
  holderName: string | null;
  blockKey: string | null;
  slotNumber: number;
  finalizedAt: Date | string | null;
};
