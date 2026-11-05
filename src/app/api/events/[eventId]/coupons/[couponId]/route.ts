import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auditLogs, coupons, events } from "@/db/schema";
import { authorizeCoupons } from "@/features/coupons/api-auth";
import { db } from "@/lib/db";

type RouteContext = {
  params: Promise<{ eventId: string; couponId: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const bodySchema = z.object({
  status: z.enum(["ACTIVE", "INACTIVE", "DISQUALIFIED"]),
});

export async function PATCH(request: Request, { params }: RouteContext) {
  const authorization = await authorizeCoupons("manage");
  if (authorization.response) {
    return authorization.response;
  }

  const { eventId, couponId } = await params;
  if (!uuidPattern.test(eventId) || !uuidPattern.test(couponId)) {
    return Response.json({ error: "ID kupon tidak valid." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return Response.json(
      { error: "Data perubahan tidak valid." },
      { status: 400 },
    );
  }
  const parsed = bodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: "Status kupon tidak valid." },
      { status: 400 },
    );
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

    const [coupon] = await tx
      .select({
        id: coupons.id,
        couponNumber: coupons.couponNumber,
        status: coupons.status,
      })
      .from(coupons)
      .where(and(eq(coupons.id, couponId), eq(coupons.eventId, eventId)))
      .for("update")
      .limit(1);
    if (!coupon) {
      return { kind: "COUPON_NOT_FOUND" } as const;
    }
    if (coupon.status === parsed.data.status) {
      return {
        kind: "UNCHANGED",
        status: coupon.status,
      } as const;
    }

    const [updated] = await tx
      .update(coupons)
      .set({ status: parsed.data.status, updatedAt: new Date() })
      .where(eq(coupons.id, coupon.id))
      .returning({ status: coupons.status });
    if (!updated) {
      return { kind: "COUPON_NOT_FOUND" } as const;
    }

    await tx.insert(auditLogs).values({
      eventId,
      actorId: authorization.actor.id,
      action: "COUPON_STATUS_UPDATED",
      entityType: "coupon",
      entityId: coupon.id,
      beforeJson: {
        couponNumber: coupon.couponNumber,
        status: coupon.status,
      },
      afterJson: {
        couponNumber: coupon.couponNumber,
        status: updated.status,
      },
    });

    return { kind: "UPDATED", status: updated.status } as const;
  });

  if (outcome.kind === "NOT_FOUND") {
    return Response.json({ error: "Acara tidak ditemukan." }, { status: 404 });
  }
  if (outcome.kind === "COUPON_NOT_FOUND") {
    return Response.json({ error: "Kupon tidak ditemukan." }, { status: 404 });
  }
  if (outcome.kind === "NOT_EDITABLE") {
    return Response.json(
      { error: "Status kupon tidak dapat diubah setelah acara dikunci." },
      { status: 409 },
    );
  }

  revalidatePath(`/events/${eventId}`);
  revalidatePath(`/events/${eventId}/coupons`);
  return Response.json({
    success: true,
    changed: outcome.kind === "UPDATED",
    status: outcome.status,
  });
}
