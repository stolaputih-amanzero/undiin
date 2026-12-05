import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auditLogs, coupons, events } from "@/db/schema";
import { authorizeCoupons } from "@/features/coupons/api-auth";
import { rebalanceEventBlocksIfAutoSync } from "@/features/coupons/auto-block-sync";
import { db } from "@/lib/db";

type RouteContext = { params: Promise<{ eventId: string }> };

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const bulkEditSchema = z
  .object({
    couponIds: z
      .array(z.string().regex(uuidPattern, "ID kupon tidak valid."))
      .min(1, "Minimal satu kupon harus dipilih.")
      .max(10_000, "Maksimal 10.000 kupon per proses edit rentang."),
    holderName: z.string().trim().max(200).nullable().optional(),
    blockKey: z.string().trim().max(100).nullable().optional(),
    status: z.enum(["ACTIVE", "INACTIVE", "DISQUALIFIED"]).optional(),
  })
  .refine(
    (data) =>
      data.holderName !== undefined ||
      data.blockKey !== undefined ||
      data.status !== undefined,
    { message: "Tidak ada perubahan yang dikirim." },
  );

export async function POST(request: Request, { params }: RouteContext) {
  const authorization = await authorizeCoupons("manage");
  if (authorization.response) return authorization.response;

  const { eventId } = await params;
  if (!uuidPattern.test(eventId)) {
    return Response.json({ error: "ID acara tidak valid." }, { status: 400 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = bulkEditSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Input edit rentang tidak valid." },
      { status: 400 },
    );
  }

  const { couponIds, holderName, blockKey, status } = parsed.data;
  const uniqueIds = [...new Set(couponIds)];

  const outcome = await db.transaction(async (tx) => {
    const [event] = await tx
      .select({ id: events.id, status: events.status })
      .from(events)
      .where(eq(events.id, eventId))
      .for("update")
      .limit(1);

    if (!event) return { kind: "NOT_FOUND" } as const;
    if (event.status !== "DRAFT" && event.status !== "READY") {
      return { kind: "NOT_EDITABLE" } as const;
    }

    const updateFields: Partial<{
      holderName: string | null;
      blockKey: string | null;
      status: "ACTIVE" | "INACTIVE" | "DISQUALIFIED";
      updatedAt: Date;
    }> = {
      updatedAt: new Date(),
    };

    if (holderName !== undefined) {
      updateFields.holderName = holderName ? holderName : null;
    }
    if (status !== undefined) {
      updateFields.status = status;
    }
    if (status === "INACTIVE") {
      updateFields.blockKey = null;
    } else if (blockKey !== undefined) {
      updateFields.blockKey = blockKey ? blockKey.toLocaleUpperCase("en-US") : null;
    }

    let updatedCount = 0;
    for (let offset = 0; offset < uniqueIds.length; offset += 500) {
      const batch = uniqueIds.slice(offset, offset + 500);
      const updated = await tx
        .update(coupons)
        .set(updateFields)
        .where(and(eq(coupons.eventId, eventId), inArray(coupons.id, batch)))
        .returning({ id: coupons.id });
      updatedCount += updated.length;
    }

    if (updatedCount === 0) {
      return { kind: "NO_MATCHES" } as const;
    }

    await tx.insert(auditLogs).values({
      eventId,
      actorId: authorization.actor.id,
      action: "COUPONS_RANGE_EDITED",
      entityType: "event",
      entityId: eventId,
      afterJson: {
        updatedCount,
        ...(holderName !== undefined ? { holderName: updateFields.holderName } : {}),
        ...(blockKey !== undefined || status === "INACTIVE"
          ? { blockKey: updateFields.blockKey ?? null }
          : {}),
        ...(status !== undefined ? { status } : {}),
      },
    });

    const syncResult = await rebalanceEventBlocksIfAutoSync(tx, eventId);

    return {
      kind: "UPDATED",
      updatedCount,
      autoSynced: syncResult?.synced ?? false,
      syncedBlockCount: syncResult?.blockCount ?? 0,
      syncedActiveCount: syncResult?.activeCount ?? 0,
    } as const;
  });

  if (outcome.kind === "NOT_FOUND") {
    return Response.json({ error: "Acara tidak ditemukan." }, { status: 404 });
  }
  if (outcome.kind === "NOT_EDITABLE") {
    return Response.json(
      { error: "Kupon hanya dapat diubah sebelum acara dikunci." },
      { status: 409 },
    );
  }
  if (outcome.kind === "NO_MATCHES") {
    return Response.json(
      { error: "Kupon pada rentang ini tidak ditemukan." },
      { status: 404 },
    );
  }

  revalidatePath(`/events/${eventId}`);
  revalidatePath(`/events/${eventId}/coupons`);
  revalidatePath("/dashboard");
  return Response.json({
    success: true,
    updatedCount: outcome.updatedCount,
    autoSynced: outcome.autoSynced,
    syncedBlockCount: outcome.syncedBlockCount,
    syncedActiveCount: outcome.syncedActiveCount,
  });
}

