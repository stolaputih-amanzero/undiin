import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auditLogs, coupons, events } from "@/db/schema";
import { authorizeCoupons } from "@/features/coupons/api-auth";
import { rebalanceEventBlocksIfAutoSync } from "@/features/coupons/auto-block-sync";
import {
  CouponBlockError,
  filterCouponsByList,
  filterCouponsByRange,
} from "@/features/coupons/block-distribution";
import { db } from "@/lib/db";

type RouteContext = { params: Promise<{ eventId: string }> };

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const bulkStatusSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("range"),
    startNumber: z.string().trim().min(1, "Nomor awal wajib diisi.").max(128),
    endNumber: z.string().trim().min(1, "Nomor akhir wajib diisi.").max(128),
    targetStatus: z.enum(["INACTIVE", "ACTIVE"]),
    dryRun: z.boolean().optional(),
  }),
  z.object({
    mode: z.literal("list"),
    text: z.string().trim().min(1, "Daftar nomor kupon wajib diisi.").max(2_000_000),
    targetStatus: z.enum(["INACTIVE", "ACTIVE"]),
    dryRun: z.boolean().optional(),
  }),
]);

export async function POST(request: Request, { params }: RouteContext) {
  const authorization = await authorizeCoupons("manage");
  if (authorization.response) return authorization.response;

  const { eventId } = await params;
  if (!uuidPattern.test(eventId)) {
    return Response.json({ error: "ID acara tidak valid." }, { status: 400 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = bulkStatusSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Input tidak valid." },
      { status: 400 },
    );
  }

  const input = parsed.data;

  try {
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

      const allCoupons = await tx
        .select({
          id: coupons.id,
          couponNumber: coupons.couponNumber,
          normalizedNumber: coupons.normalizedNumber,
          status: coupons.status,
          blockKey: coupons.blockKey,
        })
        .from(coupons)
        .where(eq(coupons.eventId, eventId));

      if (allCoupons.length === 0) {
        return { kind: "EMPTY" } as const;
      }

      let matched: typeof allCoupons = [];
      let notFound: string[] = [];

      if (input.mode === "range") {
        matched = filterCouponsByRange(
          allCoupons,
          input.startNumber,
          input.endNumber,
        );
      } else {
        const listResult = filterCouponsByList(allCoupons, input.text);
        matched = listResult.matched;
        notFound = listResult.notFound;
      }

      const toChange = matched.filter((c) => c.status !== input.targetStatus);
      const currentActiveCount = allCoupons.filter(
        (c) => c.status === "ACTIVE",
      ).length;
      const activeDelta =
        input.targetStatus === "INACTIVE"
          ? -toChange.filter((c) => c.status === "ACTIVE").length
          : toChange.length;
      const remainingActiveAfter = currentActiveCount + activeDelta;

      const preview = {
        matchedTotal: matched.length,
        willChangeCount: toChange.length,
        alreadyInTargetCount: matched.length - toChange.length,
        currentActiveCount,
        remainingActiveAfter,
        firstMatched: matched[0]?.couponNumber ?? null,
        lastMatched: matched.at(-1)?.couponNumber ?? null,
        sample: matched.slice(0, 8).map((c) => ({
          couponNumber: c.couponNumber,
          currentStatus: c.status,
          blockKey: c.blockKey,
        })),
        notFoundCount: notFound.length,
        notFoundSample: notFound.slice(0, 10),
        hadBlocksOnChanged: toChange.some((c) => Boolean(c.blockKey)),
      };

      if (input.dryRun) {
        return { kind: "PREVIEW", preview } as const;
      }

      if (toChange.length === 0) {
        return { kind: "NO_CHANGES", preview } as const;
      }

      const idsToUpdate = toChange.map((c) => c.id);
      for (let offset = 0; offset < idsToUpdate.length; offset += 500) {
        const batch = idsToUpdate.slice(offset, offset + 500);
        await tx
          .update(coupons)
          .set({
            status: input.targetStatus,
            ...(input.targetStatus === "INACTIVE" ? { blockKey: null } : {}),
            updatedAt: new Date(),
          })
          .where(and(eq(coupons.eventId, eventId), inArray(coupons.id, batch)));
      }

      await tx.insert(auditLogs).values({
        eventId,
        actorId: authorization.actor.id,
        action: "COUPONS_BULK_STATUS_UPDATED",
        entityType: "event",
        entityId: eventId,
        afterJson: {
          mode: input.mode,
          ...(input.mode === "range"
            ? { startNumber: input.startNumber, endNumber: input.endNumber }
            : {}),
          targetStatus: input.targetStatus,
          changedCount: toChange.length,
          remainingActiveAfter,
        },
      });

      const syncResult = await rebalanceEventBlocksIfAutoSync(tx, eventId);

      return {
        kind: "UPDATED",
        preview,
        updatedCount: toChange.length,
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
        { error: "Status kupon hanya dapat diubah sebelum acara dikunci." },
        { status: 409 },
      );
    }
    if (outcome.kind === "EMPTY") {
      return Response.json(
        { error: "Belum ada kupon yang terdaftar di acara ini." },
        { status: 400 },
      );
    }
    if (outcome.kind === "PREVIEW") {
      return Response.json({ preview: outcome.preview });
    }
    if (outcome.kind === "NO_CHANGES") {
      return Response.json(
        {
          error:
            outcome.preview.matchedTotal === 0
              ? "Tidak ada nomor kupon yang cocok dengan input tersebut."
              : `Semua ${outcome.preview.matchedTotal} kupon yang cocok sudah berstatus ${input.targetStatus}.`,
          preview: outcome.preview,
        },
        { status: 400 },
      );
    }

    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/events/${eventId}/coupons`);
    return Response.json({
      success: true,
      updatedCount: outcome.updatedCount,
      autoSynced: outcome.autoSynced,
      syncedBlockCount: outcome.syncedBlockCount,
      syncedActiveCount: outcome.syncedActiveCount,
      preview: outcome.preview,
    });
  } catch (error) {
    if (error instanceof CouponBlockError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}

