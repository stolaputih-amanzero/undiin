import {
  and,
  count,
  countDistinct,
  eq,
  inArray,
  isNull,
  or,
} from "drizzle-orm";
import {
  drawSessions,
  draws,
  events,
  prizes,
  prizeSlots,
  winners,
} from "../../db/schema";
import { db } from "../../lib/db";
import { evaluateCompletionPreflight } from "./completion-preflight";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export { evaluateCompletionPreflight } from "./completion-preflight";

export async function getEventCompletionPreflight(eventId: string) {
  const [event] = await db
    .select({ status: events.status })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  if (!event) return null;

  const [
    activeSlotRows,
    finalizedSlotRows,
    unresolvedDrawRows,
    openSessionRows,
  ] = await Promise.all([
    db
      .select({ total: count() })
      .from(prizeSlots)
      .innerJoin(prizes, eq(prizeSlots.prizeId, prizes.id))
      .where(and(eq(prizes.eventId, eventId), eq(prizes.status, "ACTIVE"))),
    db
      .select({ total: countDistinct(prizeSlots.id) })
      .from(draws)
      .innerJoin(drawSessions, eq(draws.sessionId, drawSessions.id))
      .innerJoin(prizeSlots, eq(draws.prizeSlotId, prizeSlots.id))
      .innerJoin(prizes, eq(prizeSlots.prizeId, prizes.id))
      .leftJoin(winners, eq(winners.drawId, draws.id))
      .where(
        and(
          eq(drawSessions.eventId, eventId),
          eq(prizes.status, "ACTIVE"),
          eq(draws.status, "FINALIZED"),
          or(isNull(winners.id), eq(winners.status, "CONFIRMED")),
        ),
      ),
    db
      .select({ total: count() })
      .from(draws)
      .innerJoin(drawSessions, eq(draws.sessionId, drawSessions.id))
      .where(
        and(
          eq(drawSessions.eventId, eventId),
          inArray(draws.status, ["REQUESTED", "SELECTED", "CONFIRMED"]),
        ),
      ),
    db
      .select({ total: count() })
      .from(drawSessions)
      .where(
        and(eq(drawSessions.eventId, eventId), eq(drawSessions.status, "OPEN")),
      ),
  ]);

  const activeSlotCount = activeSlotRows[0]?.total ?? 0;
  const finalizedSlotCount = finalizedSlotRows[0]?.total ?? 0;
  const unresolvedDrawCount = unresolvedDrawRows[0]?.total ?? 0;
  const openSessionCount = openSessionRows[0]?.total ?? 0;

  return {
    eventStatus: event.status,
    ...evaluateCompletionPreflight({
      eventStatus: event.status,
      activeSlotCount,
      finalizedSlotCount,
      unresolvedDrawCount,
      openSessionCount,
    }),
  };
}

export async function getEventCompletionCounts(
  tx: Transaction,
  eventId: string,
) {
  const [activeSlotRows] = await tx
    .select({ total: count() })
    .from(prizeSlots)
    .innerJoin(prizes, eq(prizeSlots.prizeId, prizes.id))
    .where(and(eq(prizes.eventId, eventId), eq(prizes.status, "ACTIVE")));
  const [finalizedSlotRows] = await tx
    .select({ total: countDistinct(prizeSlots.id) })
    .from(draws)
    .innerJoin(drawSessions, eq(draws.sessionId, drawSessions.id))
    .innerJoin(prizeSlots, eq(draws.prizeSlotId, prizeSlots.id))
    .innerJoin(prizes, eq(prizeSlots.prizeId, prizes.id))
    .leftJoin(winners, eq(winners.drawId, draws.id))
    .where(
      and(
        eq(drawSessions.eventId, eventId),
        eq(prizes.status, "ACTIVE"),
        eq(draws.status, "FINALIZED"),
        or(isNull(winners.id), eq(winners.status, "CONFIRMED")),
      ),
    );
  const [unresolvedDrawRows] = await tx
    .select({ total: count() })
    .from(draws)
    .innerJoin(drawSessions, eq(draws.sessionId, drawSessions.id))
    .where(
      and(
        eq(drawSessions.eventId, eventId),
        inArray(draws.status, ["REQUESTED", "SELECTED", "CONFIRMED"]),
      ),
    );
  const [openSessionRows] = await tx
    .select({ total: count() })
    .from(drawSessions)
    .where(
      and(eq(drawSessions.eventId, eventId), eq(drawSessions.status, "OPEN")),
    );

  return {
    activeSlotCount: activeSlotRows?.total ?? 0,
    finalizedSlotCount: finalizedSlotRows?.total ?? 0,
    unresolvedDrawCount: unresolvedDrawRows?.total ?? 0,
    openSessionCount: openSessionRows?.total ?? 0,
  };
}
