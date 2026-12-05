import { and, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auditLogs, coupons, events } from "@/db/schema";
import { authorizeCoupons } from "@/features/coupons/api-auth";
import { rebalanceEventBlocksIfAutoSync } from "@/features/coupons/auto-block-sync";
import { db } from "@/lib/db";

type RouteContext = {
  params: Promise<{ eventId: string; couponId: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const patchSchema = z
  .object({
    status: z.enum(["ACTIVE", "INACTIVE", "DISQUALIFIED"]).optional(),
    couponNumber: z
      .string()
      .trim()
      .min(1, "Nomor kupon tidak boleh kosong.")
      .max(128, "Nomor kupon maksimal 128 karakter.")
      .optional(),
    holderName: z.string().trim().max(255).nullable().optional(),
    blockKey: z.string().trim().max(100).nullable().optional(),
  })
  .refine(
    (data) =>
      data.status !== undefined ||
      data.couponNumber !== undefined ||
      data.holderName !== undefined ||
      data.blockKey !== undefined,
    { message: "Tidak ada data perubahan yang dikirim." },
  );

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
  const parsed = patchSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Data kupon tidak valid." },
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
        normalizedNumber: coupons.normalizedNumber,
        holderName: coupons.holderName,
        blockKey: coupons.blockKey,
        status: coupons.status,
      })
      .from(coupons)
      .where(and(eq(coupons.id, couponId), eq(coupons.eventId, eventId)))
      .for("update")
      .limit(1);
    if (!coupon) {
      return { kind: "COUPON_NOT_FOUND" } as const;
    }

    const nextCouponNumber = parsed.data.couponNumber ?? coupon.couponNumber;
    const nextNormalizedNumber = nextCouponNumber.toLocaleUpperCase("en-US");

    if (nextNormalizedNumber !== coupon.normalizedNumber) {
      const [existing] = await tx
        .select({ id: coupons.id })
        .from(coupons)
        .where(
          and(
            eq(coupons.eventId, eventId),
            eq(coupons.normalizedNumber, nextNormalizedNumber),
            ne(coupons.id, coupon.id),
          ),
        )
        .limit(1);
      if (existing) {
        return { kind: "DUPLICATE_NUMBER" } as const;
      }
    }

    const nextStatus = parsed.data.status ?? coupon.status;
    const nextHolderName =
      parsed.data.holderName !== undefined
        ? parsed.data.holderName?.trim() || null
        : coupon.holderName;
    const nextBlockKey =
      parsed.data.blockKey !== undefined
        ? parsed.data.blockKey?.trim().toLocaleUpperCase() || null
        : coupon.blockKey;

    const hasChanges =
      nextStatus !== coupon.status ||
      nextCouponNumber !== coupon.couponNumber ||
      nextHolderName !== coupon.holderName ||
      nextBlockKey !== coupon.blockKey;

    if (!hasChanges) {
      return {
        kind: "UNCHANGED",
        coupon: {
          id: coupon.id,
          couponNumber: coupon.couponNumber,
          holderName: coupon.holderName,
          blockKey: coupon.blockKey,
          status: coupon.status,
        },
      } as const;
    }

    const [updated] = await tx
      .update(coupons)
      .set({
        couponNumber: nextCouponNumber,
        normalizedNumber: nextNormalizedNumber,
        holderName: nextHolderName,
        blockKey: nextBlockKey,
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(eq(coupons.id, coupon.id))
      .returning({
        id: coupons.id,
        couponNumber: coupons.couponNumber,
        holderName: coupons.holderName,
        blockKey: coupons.blockKey,
        status: coupons.status,
      });

    if (!updated) {
      return { kind: "COUPON_NOT_FOUND" } as const;
    }

    await tx.insert(auditLogs).values({
      eventId,
      actorId: authorization.actor.id,
      action: "COUPON_UPDATED",
      entityType: "coupon",
      entityId: coupon.id,
      beforeJson: {
        couponNumber: coupon.couponNumber,
        holderName: coupon.holderName,
        blockKey: coupon.blockKey,
        status: coupon.status,
      },
      afterJson: {
        couponNumber: updated.couponNumber,
        holderName: updated.holderName,
        blockKey: updated.blockKey,
        status: updated.status,
      },
    });

    await rebalanceEventBlocksIfAutoSync(tx, eventId);

    return { kind: "UPDATED", coupon: updated } as const;
  });

  if (outcome.kind === "NOT_FOUND") {
    return Response.json({ error: "Acara tidak ditemukan." }, { status: 404 });
  }
  if (outcome.kind === "COUPON_NOT_FOUND") {
    return Response.json({ error: "Kupon tidak ditemukan." }, { status: 404 });
  }
  if (outcome.kind === "DUPLICATE_NUMBER") {
    return Response.json(
      { error: "Nomor kupon sudah digunakan oleh kupon lain di acara ini." },
      { status: 409 },
    );
  }
  if (outcome.kind === "NOT_EDITABLE") {
    return Response.json(
      { error: "Kupon tidak dapat diubah setelah acara dikunci atau diundi." },
      { status: 409 },
    );
  }

  revalidatePath(`/events/${eventId}`);
  revalidatePath(`/events/${eventId}/coupons`);
  return Response.json({
    success: true,
    changed: outcome.kind === "UPDATED",
    coupon: outcome.coupon,
    status: outcome.coupon.status,
  });
}

export async function DELETE(request: Request, { params }: RouteContext) {
  const authorization = await authorizeCoupons("manage");
  if (authorization.response) {
    return authorization.response;
  }

  const { eventId, couponId } = await params;
  if (!uuidPattern.test(eventId) || !uuidPattern.test(couponId)) {
    return Response.json({ error: "ID kupon tidak valid." }, { status: 400 });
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

    await tx.delete(coupons).where(eq(coupons.id, coupon.id));

    await tx.insert(auditLogs).values({
      eventId,
      actorId: authorization.actor.id,
      action: "COUPON_DELETED",
      entityType: "coupon",
      entityId: coupon.id,
      beforeJson: {
        couponNumber: coupon.couponNumber,
        status: coupon.status,
      },
      afterJson: null,
    });

    return { kind: "DELETED" } as const;
  });

  if (outcome.kind === "NOT_FOUND") {
    return Response.json({ error: "Acara tidak ditemukan." }, { status: 404 });
  }
  if (outcome.kind === "COUPON_NOT_FOUND") {
    return Response.json({ error: "Kupon tidak ditemukan." }, { status: 404 });
  }
  if (outcome.kind === "NOT_EDITABLE") {
    return Response.json(
      { error: "Kupon tidak dapat dihapus setelah acara dikunci atau diundi." },
      { status: 409 },
    );
  }

  revalidatePath(`/events/${eventId}`);
  revalidatePath(`/events/${eventId}/coupons`);
  return Response.json({ success: true });
}
