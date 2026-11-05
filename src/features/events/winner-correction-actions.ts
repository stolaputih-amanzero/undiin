"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import {
  auditLogs,
  coupons,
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
    if (event.status !== "COMPLETED") {
      return { kind: "NOT_COMPLETED" } as const;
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
        couponNumber: coupons.couponNumber,
        holderName: coupons.holderName,
        prizeName: prizes.name,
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
    const [voided] = await tx
      .update(winners)
      .set({ status: "VOID", voidedAt: now, voidReason: reason })
      .where(and(eq(winners.id, winner.id), eq(winners.status, "CONFIRMED")))
      .returning({ id: winners.id });
    if (!voided) return { kind: "ALREADY_CORRECTED" } as const;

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
      },
      reason,
    });
    return { kind: "VOIDED" } as const;
  });

  if (outcome.kind === "NOT_FOUND") {
    return { error: "Acara tidak ditemukan." };
  }
  if (outcome.kind === "NOT_COMPLETED") {
    return { error: "Koreksi hanya dapat dilakukan setelah acara selesai." };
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

  revalidatePath(`/events/${eventId}/results`);
  revalidatePath(`/events/${eventId}/results/print`);
  revalidatePath(`/api/events/${eventId}/results`);
  return {
    success: "Pemenang dibatalkan dan koreksi tercatat di audit trail.",
  };
}
