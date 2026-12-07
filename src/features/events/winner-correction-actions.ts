"use server";

import { and, count, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import {
  auditLogs,
  coupons,
  drawSessions,
  draws,
  events,
  prizeSlots,
  prizes,
  winners,
} from "@/db/schema";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/require-role";

export type WinnerCorrectionState = {
  error?: string;
  success?: string;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function voidFinalWinner(
  _previousState: WinnerCorrectionState,
  formData: FormData,
): Promise<WinnerCorrectionState> {
  const actor = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  const eventId = formData.get("eventId");
  const winnerId = formData.get("winnerId");
  const reasonValue = formData.get("reason");
  const modeValue = formData.get("mode");
  const mode = modeValue === "CANCEL_SLOT" ? "CANCEL_SLOT" : "REDRAW";

  if (
    typeof eventId !== "string" ||
    !uuidPattern.test(eventId) ||
    typeof winnerId !== "string" ||
    !uuidPattern.test(winnerId)
  ) {
    return { error: "ID acara atau pemenang tidak valid." };
  }
  if (typeof reasonValue !== "string" || !reasonValue.trim()) {
    return { error: "Alasan koreksi wajib diisi." };
  }
  const reason = reasonValue.trim();
  if (reason.length > 1000) {
    return { error: "Alasan koreksi maksimal 1.000 karakter." };
  }

  const outcome = await db.transaction(async (tx) => {
    const [event] = await tx
      .select({ id: events.id, status: events.status })
      .from(events)
      .where(eq(events.id, eventId))
      .for("update")
      .limit(1);
    if (!event) return { kind: "NOT_FOUND" } as const;
    if (event.status !== "COMPLETED" && event.status !== "RUNNING") {
      return { kind: "NOT_EDITABLE" } as const;
    }

    const [winner] = await tx
      .select({
        id: winners.id,
        drawId: winners.drawId,
        couponId: winners.couponId,
        prizeId: winners.prizeId,
        status: winners.status,
      })
      .from(winners)
      .where(and(eq(winners.id, winnerId), eq(winners.eventId, event.id)))
      .for("update")
      .limit(1);
    if (!winner) return { kind: "WINNER_NOT_FOUND" } as const;
    if (winner.status !== "CONFIRMED") {
      return { kind: "ALREADY_CORRECTED" } as const;
    }

    const [detail] = await tx
      .select({
        drawStatus: draws.status,
        sessionId: draws.sessionId,
        prizeSlotId: draws.prizeSlotId,
        couponNumber: coupons.couponNumber,
        holderName: coupons.holderName,
        prizeName: prizes.name,
        prizeQuantity: prizes.quantity,
        prizeStatus: prizes.status,
        slotNumber: prizeSlots.slotNumber,
      })
      .from(draws)
      .innerJoin(coupons, eq(draws.couponId, coupons.id))
      .innerJoin(prizes, eq(draws.prizeId, prizes.id))
      .leftJoin(prizeSlots, eq(draws.prizeSlotId, prizeSlots.id))
      .where(eq(draws.id, winner.drawId))
      .limit(1);
    if (!detail || detail.drawStatus !== "FINALIZED") {
      return { kind: "DRAW_NOT_FINALIZED" } as const;
    }

    const now = new Date();
    if (mode === "REDRAW" && event.status === "COMPLETED") {
      const [session] = await tx
        .select({ id: drawSessions.id, status: drawSessions.status })
        .from(drawSessions)
        .where(
          and(
            eq(drawSessions.id, detail.sessionId),
            eq(drawSessions.eventId, event.id),
          ),
        )
        .for("update")
        .limit(1);
      if (!session || session.status !== "CLOSED") {
        return { kind: "SESSION_NOT_CLOSED" } as const;
      }
    }

    const [voided] = await tx
      .update(winners)
      .set({ status: "VOID", voidedAt: now, voidReason: reason })
      .where(and(eq(winners.id, winner.id), eq(winners.status, "CONFIRMED")))
      .returning({ id: winners.id });
    if (!voided) return { kind: "ALREADY_CORRECTED" } as const;

    let remainingSlotCount: number | null = null;
    let nextPrizeStatus: string = detail.prizeStatus;

    if (mode === "CANCEL_SLOT") {
      if (detail.prizeSlotId) {
        await tx
          .select({ id: prizes.id })
          .from(prizes)
          .where(eq(prizes.id, winner.prizeId))
          .for("update")
          .limit(1);

        await tx
          .update(draws)
          .set({ prizeSlotId: null })
          .where(eq(draws.prizeSlotId, detail.prizeSlotId));

        await tx
          .delete(prizeSlots)
          .where(eq(prizeSlots.id, detail.prizeSlotId));

        const [remainingRow] = await tx
          .select({ total: count() })
          .from(prizeSlots)
          .where(eq(prizeSlots.prizeId, winner.prizeId));
        remainingSlotCount = remainingRow?.total ?? 0;

        if (remainingSlotCount === 0) {
          nextPrizeStatus = "INACTIVE";
          await tx
            .update(prizes)
            .set({ status: "INACTIVE", updatedAt: now })
            .where(eq(prizes.id, winner.prizeId));
        } else {
          await tx
            .update(prizes)
            .set({ quantity: remainingSlotCount, updatedAt: now })
            .where(eq(prizes.id, winner.prizeId));
        }
      }
    } else if (event.status === "COMPLETED") {
      const [reopenedSession] = await tx
        .update(drawSessions)
        .set({ status: "OPEN", endedAt: null })
        .where(
          and(
            eq(drawSessions.id, detail.sessionId),
            eq(drawSessions.eventId, event.id),
            eq(drawSessions.status, "CLOSED"),
          ),
        )
        .returning({ id: drawSessions.id });
      if (!reopenedSession) {
        return { kind: "SESSION_NOT_CLOSED" } as const;
      }

      const [reopenedEvent] = await tx
        .update(events)
        .set({ status: "RUNNING", completedAt: null, updatedAt: now })
        .where(and(eq(events.id, event.id), eq(events.status, "COMPLETED")))
        .returning({ id: events.id });
      if (!reopenedEvent) {
        return { kind: "NOT_EDITABLE" } as const;
      }
    }

    await tx.insert(auditLogs).values({
      eventId: event.id,
      actorId: actor.id,
      action: "WINNER_VOIDED",
      entityType: "winner",
      entityId: winner.id,
      beforeJson: {
        status: "CONFIRMED",
        drawId: winner.drawId,
        couponId: winner.couponId,
        couponNumber: detail.couponNumber,
        holderName: detail.holderName,
        prizeId: winner.prizeId,
        prizeName: detail.prizeName,
        slotNumber: detail.slotNumber,
      },
      afterJson: {
        status: "VOID",
        voidedAt: now.toISOString(),
        reason,
        drawId: winner.drawId,
        mode,
        ...(mode === "CANCEL_SLOT"
          ? { slotRemoved: Boolean(detail.prizeSlotId), remainingSlotCount }
          : {}),
      },
      reason,
    });
    if (mode === "CANCEL_SLOT" && detail.prizeSlotId) {
      await tx.insert(auditLogs).values({
        eventId: event.id,
        actorId: actor.id,
        action: "PRIZE_SLOT_CANCELLED",
        entityType: "prize",
        entityId: winner.prizeId,
        beforeJson: {
          prizeName: detail.prizeName,
          quantity: detail.prizeQuantity,
          status: detail.prizeStatus,
          slotNumber: detail.slotNumber,
          winnerId: winner.id,
        },
        afterJson: {
          prizeName: detail.prizeName,
          quantity:
            remainingSlotCount !== null && remainingSlotCount > 0
              ? remainingSlotCount
              : detail.prizeQuantity,
          status: nextPrizeStatus,
          removedSlotNumber: detail.slotNumber,
          remainingSlotCount,
        },
        reason,
      });
    } else if (mode === "REDRAW" && event.status === "COMPLETED") {
      await tx.insert(auditLogs).values({
        eventId: event.id,
        actorId: actor.id,
        action: "EVENT_REOPENED_FOR_REDRAW",
        entityType: "event",
        entityId: event.id,
        beforeJson: { status: "COMPLETED" },
        afterJson: {
          status: "RUNNING",
          drawSessionId: detail.sessionId,
          prizeId: winner.prizeId,
          slotNumber: detail.slotNumber,
          winnerId: winner.id,
        },
        reason,
      });
    }
    return { kind: "VOIDED", mode } as const;
  });

  if (outcome.kind === "NOT_FOUND") {
    return { error: "Acara tidak ditemukan." };
  }
  if (outcome.kind === "NOT_EDITABLE") {
    return { error: "Acara tidak dapat dibuka kembali untuk undian ulang." };
  }
  if (outcome.kind === "SESSION_NOT_CLOSED") {
    return { error: "Sesi undian tidak dapat dibuka kembali." };
  }
  if (outcome.kind === "WINNER_NOT_FOUND") {
    return { error: "Pemenang tidak ditemukan pada acara ini." };
  }
  if (outcome.kind === "ALREADY_CORRECTED") {
    return { error: "Pemenang ini sudah dikoreksi." };
  }
  if (outcome.kind === "DRAW_NOT_FINALIZED") {
    return { error: "Draw terkait tidak berstatus final; koreksi dibatalkan." };
  }

  revalidatePath(`/events/${eventId}`);
  revalidatePath(`/events/${eventId}/results`);
  revalidatePath(`/events/${eventId}/results/print`);
  revalidatePath(`/api/events/${eventId}/results`);
  revalidatePath(`/events/${eventId}/operator`);
  revalidatePath(`/operator/${eventId}`);
  revalidatePath(`/presentation/${eventId}`);
  return {
    success:
      outcome.mode === "CANCEL_SLOT"
        ? "Pemenang dibatalkan dan slot hadiah ditutup permanen (tanpa undian ulang)."
        : "Pemenang dibatalkan. Slot hadiah dibuka kembali untuk undian ulang.",
  };
}
