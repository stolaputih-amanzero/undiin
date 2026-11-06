import { count, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auditLogs, coupons, events } from "@/db/schema";
import { authorizeCoupons } from "@/features/coupons/api-auth";
import { db } from "@/lib/db";

type RouteContext = {
  params: Promise<{ eventId: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function DELETE(request: Request, { params }: RouteContext) {
  const authorization = await authorizeCoupons("manage");
  if (authorization.response) {
    return authorization.response;
  }

  const { eventId } = await params;
  if (!uuidPattern.test(eventId)) {
    return Response.json({ error: "ID acara tidak valid." }, { status: 400 });
  }

  const outcome = await db.transaction(async (tx) => {
    const [event] = await tx
      .select({ id: events.id, status: events.status })
      .from(events)
      .where(eq(events.id, eventId))
      .for("update")
      .limit(1);
    if (!event) {
      return { kind: "NOT_FOUND" } as const;
    }
    if (event.status !== "DRAFT" && event.status !== "READY") {
      return { kind: "NOT_EDITABLE" } as const;
    }

    const [countResult] = await tx
      .select({ total: count() })
      .from(coupons)
      .where(eq(coupons.eventId, eventId));
    const totalDeleted = countResult?.total ?? 0;

    if (totalDeleted > 0) {
      await tx.delete(coupons).where(eq(coupons.eventId, eventId));

      await tx.insert(auditLogs).values({
        eventId,
        actorId: authorization.actor.id,
        action: "COUPONS_RESET",
        entityType: "event",
        entityId: event.id,
        beforeJson: { totalCoupons: totalDeleted },
        afterJson: { totalCoupons: 0 },
      });
    }

    return { kind: "RESET", count: totalDeleted } as const;
  });

  if (outcome.kind === "NOT_FOUND") {
    return Response.json({ error: "Acara tidak ditemukan." }, { status: 404 });
  }
  if (outcome.kind === "NOT_EDITABLE") {
    return Response.json(
      { error: "Kupon tidak dapat direset setelah acara dikunci atau diundi." },
      { status: 409 },
    );
  }

  revalidatePath(`/events/${eventId}`);
  revalidatePath(`/events/${eventId}/coupons`);
  return Response.json({ success: true, count: outcome.count });
}
