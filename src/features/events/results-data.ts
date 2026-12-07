import { and, asc, count, desc, eq } from "drizzle-orm";
import {
  auditLogs,
  coupons,
  drawSessions,
  draws,
  events,
  prizes,
  prizeSlots,
  users,
  winners,
} from "@/db/schema";
import { db } from "@/lib/db";

export async function getEventResults(eventId: string) {
  const [
    eventRows,
    prizeRows,
    winnerRows,
    rejectedRows,
    winnerCorrectionRows,
    archiveRows,
  ] = await Promise.all([
    db
      .select({
        id: events.id,
        title: events.title,
        status: events.status,
        eventAt: events.eventAt,
        location: events.location,
        completedAt: events.completedAt,
        presentationToken: events.presentationToken,
      })
      .from(events)
      .where(eq(events.id, eventId))
      .limit(1),
    db
      .select({
        id: prizes.id,
        name: prizes.name,
        category: prizes.category,
        quantity: prizes.quantity,
        status: prizes.status,
        drawOrder: prizes.drawOrder,
        slotCount: count(prizeSlots.id),
      })
      .from(prizes)
      .leftJoin(prizeSlots, eq(prizeSlots.prizeId, prizes.id))
      .where(eq(prizes.eventId, eventId))
      .groupBy(prizes.id)
      .orderBy(asc(prizes.drawOrder)),
    db
      .select({
        id: winners.id,
        prizeId: prizes.id,
        prizeName: prizes.name,
        prizeCategory: prizes.category,
        prizeTier: prizes.tier,
        prizeDescription: prizes.description,
        slotNumber: prizeSlots.slotNumber,
        couponNumber: coupons.couponNumber,
        holderName: coupons.holderName,
        phone: coupons.phone,
        email: coupons.email,
        blockKey: coupons.blockKey,
        photoUrl: winners.photoUrl,
        finalizedAt: draws.finalizedAt,
        createdAt: winners.createdAt,
        strategy: draws.strategy,
        policySnapshot: draws.policySnapshot,
        sequenceNo: draws.sequenceNo,
        poolSize: draws.poolSize,
        operatorName: users.name,
      })
      .from(winners)
      .innerJoin(draws, eq(winners.drawId, draws.id))
      .innerJoin(coupons, eq(winners.couponId, coupons.id))
      .innerJoin(prizes, eq(winners.prizeId, prizes.id))
      .leftJoin(prizeSlots, eq(draws.prizeSlotId, prizeSlots.id))
      .leftJoin(users, eq(draws.requestedBy, users.id))
      .where(
        and(
          eq(winners.eventId, eventId),
          eq(winners.status, "CONFIRMED"),
          eq(draws.status, "FINALIZED"),
        ),
      )
      .orderBy(desc(draws.finalizedAt), asc(draws.sequenceNo)),
    db
      .select({
        id: draws.id,
        prizeName: prizes.name,
        slotNumber: prizeSlots.slotNumber,
        couponNumber: coupons.couponNumber,
        holderName: coupons.holderName,
        requestedAt: draws.requestedAt,
        rejectedAt: auditLogs.createdAt,
        rejectionCode: draws.rejectionCode,
        rejectionReason: draws.rejectionReason,
        strategy: draws.strategy,
        policySnapshot: draws.policySnapshot,
        sequenceNo: draws.sequenceNo,
      })
      .from(draws)
      .innerJoin(drawSessions, eq(draws.sessionId, drawSessions.id))
      .innerJoin(prizes, eq(draws.prizeId, prizes.id))
      .leftJoin(coupons, eq(draws.couponId, coupons.id))
      .leftJoin(prizeSlots, eq(draws.prizeSlotId, prizeSlots.id))
      .leftJoin(
        auditLogs,
        and(
          eq(auditLogs.entityType, "draw"),
          eq(auditLogs.entityId, draws.id),
          eq(auditLogs.action, "DRAW_REJECTED"),
        ),
      )
      .where(
        and(eq(drawSessions.eventId, eventId), eq(draws.status, "REJECTED")),
      )
      .orderBy(desc(draws.requestedAt), desc(draws.sequenceNo)),
    db
      .select({
        id: auditLogs.id,
        entityId: auditLogs.entityId,
        actorName: users.name,
        reason: auditLogs.reason,
        beforeJson: auditLogs.beforeJson,
        afterJson: auditLogs.afterJson,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorId, users.id))
      .where(
        and(
          eq(auditLogs.eventId, eventId),
          eq(auditLogs.action, "WINNER_VOIDED"),
        ),
      )
      .orderBy(desc(auditLogs.createdAt)),
    db
      .select({
        id: auditLogs.id,
        actorName: users.name,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorId, users.id))
      .where(
        and(
          eq(auditLogs.eventId, eventId),
          eq(auditLogs.action, "EVENT_ARCHIVED"),
        ),
      )
      .orderBy(desc(auditLogs.createdAt)),
  ]);
  const [event] = eventRows;
  if (!event) return null;

  const finalizedSlotsByPrize = new Map<string, Set<number>>();
  for (const winner of winnerRows) {
    if (winner.slotNumber === null) continue;
    const slots =
      finalizedSlotsByPrize.get(winner.prizeId) ?? new Set<number>();
    slots.add(winner.slotNumber);
    finalizedSlotsByPrize.set(winner.prizeId, slots);
  }

  const visiblePrizes = prizeRows.filter(
    (prize) => prize.status !== "INACTIVE",
  );
  const completedPrizeCount = visiblePrizes.filter((prize) => {
    if (prize.status === "COMPLETED") return true;
    return (
      prize.slotCount > 0 &&
      (finalizedSlotsByPrize.get(prize.id)?.size ?? 0) >= prize.slotCount
    );
  }).length;
  const totalSlots = visiblePrizes.reduce(
    (total, prize) => total + prize.slotCount,
    0,
  );
  const remainingSlots = visiblePrizes
    .filter((prize) => prize.status === "ACTIVE")
    .reduce(
      (remaining, prize) =>
        remaining +
        Math.max(
          0,
          prize.slotCount - (finalizedSlotsByPrize.get(prize.id)?.size ?? 0),
        ),
      0,
    );

  return {
    event,
    prizes: visiblePrizes,
    winners: winnerRows,
    rejectedDraws: rejectedRows,
    winnerCorrections: winnerCorrectionRows,
    archiveHistory: archiveRows,
    summary: {
      totalPrizes: visiblePrizes.length,
      completedPrizes: completedPrizeCount,
      totalWinners: winnerRows.length,
      remainingSlots,
      totalSlots,
    },
  };
}

export async function getWinnerCertificate(eventId: string, winnerId: string) {
  const [eventRows, winnerRows] = await Promise.all([
    db
      .select({
        id: events.id,
        title: events.title,
        status: events.status,
        eventAt: events.eventAt,
        location: events.location,
        completedAt: events.completedAt,
        presentationToken: events.presentationToken,
      })
      .from(events)
      .where(eq(events.id, eventId))
      .limit(1),
    db
      .select({
        id: winners.id,
        prizeId: prizes.id,
        prizeName: prizes.name,
        prizeCategory: prizes.category,
        prizeTier: prizes.tier,
        prizeDescription: prizes.description,
        slotNumber: prizeSlots.slotNumber,
        couponNumber: coupons.couponNumber,
        holderName: coupons.holderName,
        phone: coupons.phone,
        email: coupons.email,
        blockKey: coupons.blockKey,
        photoUrl: winners.photoUrl,
        finalizedAt: draws.finalizedAt,
        createdAt: winners.createdAt,
        strategy: draws.strategy,
        policySnapshot: draws.policySnapshot,
        sequenceNo: draws.sequenceNo,
        poolSize: draws.poolSize,
        operatorName: users.name,
      })
      .from(winners)
      .innerJoin(draws, eq(winners.drawId, draws.id))
      .innerJoin(coupons, eq(winners.couponId, coupons.id))
      .innerJoin(prizes, eq(winners.prizeId, prizes.id))
      .leftJoin(prizeSlots, eq(draws.prizeSlotId, prizeSlots.id))
      .leftJoin(users, eq(draws.requestedBy, users.id))
      .where(
        and(
          eq(winners.id, winnerId),
          eq(winners.eventId, eventId),
          eq(winners.status, "CONFIRMED"),
        ),
      )
      .limit(1),
  ]);

  const [event] = eventRows;
  const [winner] = winnerRows;
  if (!event || !winner) return null;

  return { event, winner };
}
