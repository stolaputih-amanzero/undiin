"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auditLogs, drawSessions, events } from "@/db/schema";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/require-role";
import {
  evaluateCompletionPreflight,
  getEventCompletionCounts,
} from "./completion";

export type EventCompletionState = {
  error?: string;
  success?: string;
};

export async function completeEvent(
  _previousState: EventCompletionState,
  formData: FormData,
): Promise<EventCompletionState> {
  const actor = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  const eventId = formData.get("eventId");
  if (
    typeof eventId !== "string" ||
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(eventId)
  ) {
    return { error: "ID acara tidak valid." };
  }

  const outcome = await db.transaction(async (tx) => {
    const [event] = await tx
      .select()
      .from(events)
      .where(eq(events.id, eventId))
      .for("update")
      .limit(1);
    if (!event) return { error: "Acara tidak ditemukan." } as const;
    if (event.status !== "RUNNING") {
      return {
        error: "Hanya acara yang sedang berjalan dapat diselesaikan.",
      } as const;
    }

    const counts = await getEventCompletionCounts(tx, event.id);
    const preflight = evaluateCompletionPreflight({
      eventStatus: event.status,
      ...counts,
    });
    if (!preflight.isReady) {
      return {
        error: `Preflight belum lulus: ${preflight.checks
          .filter((check) => !check.ready)
          .map((check) => check.label)
          .join(", ")}.`,
      } as const;
    }

    const now = new Date();
    const [completed] = await tx
      .update(events)
      .set({ status: "COMPLETED", completedAt: now, updatedAt: now })
      .where(and(eq(events.id, event.id), eq(events.status, "RUNNING")))
      .returning({ id: events.id });
    if (!completed) {
      return {
        error: "Status acara berubah; muat ulang halaman dan periksa kembali.",
      } as const;
    }

    const closedSessions = await tx
      .update(drawSessions)
      .set({ status: "CLOSED", endedAt: now })
      .where(
        and(
          eq(drawSessions.eventId, event.id),
          eq(drawSessions.status, "OPEN"),
        ),
      )
      .returning({ id: drawSessions.id });
    for (const session of closedSessions) {
      await tx.insert(auditLogs).values({
        eventId: event.id,
        actorId: actor.id,
        action: "DRAW_SESSION_CLOSED",
        entityType: "draw_session",
        entityId: session.id,
        beforeJson: { status: "OPEN" },
        afterJson: { status: "CLOSED", reason: "EVENT_COMPLETED" },
      });
    }

    await tx.insert(auditLogs).values({
      eventId: event.id,
      actorId: actor.id,
      action: "EVENT_COMPLETED",
      entityType: "event",
      entityId: event.id,
      beforeJson: { status: event.status },
      afterJson: {
        status: "COMPLETED",
        finalizedSlotCount: counts.finalizedSlotCount,
        activeSlotCount: counts.activeSlotCount,
        closedSessionCount: closedSessions.length,
      },
    });
    return {
      success: "Acara berhasil diselesaikan dan sesi undian telah ditutup.",
    } as const;
  });

  if ("error" in outcome) return outcome;

  revalidatePath("/events");
  revalidatePath(`/events/${eventId}`);
  revalidatePath(`/events/${eventId}/results`);
  return outcome;
}
