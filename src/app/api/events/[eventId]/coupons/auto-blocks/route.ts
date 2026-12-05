import { and, eq, inArray, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auditLogs, coupons, eventConfigs, events, prizes } from "@/db/schema";
import { authorizeCoupons } from "@/features/coupons/api-auth";
import {
  computeBalancedBlockAssignments,
  CouponBlockError,
} from "@/features/coupons/block-distribution";
import { getHybridCategories } from "@/features/events/draw-strategy";
import { db } from "@/lib/db";

type RouteContext = { params: Promise<{ eventId: string }> };

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const autoBlocksSchema = z.object({
  blockCount: z.coerce.number().int().min(1).max(10_000).optional(),
  autoSyncBlocks: z.boolean().optional(),
  dryRun: z.boolean().optional(),
});

export async function POST(request: Request, { params }: RouteContext) {
  const authorization = await authorizeCoupons("manage");
  if (authorization.response) return authorization.response;

  const { eventId } = await params;
  if (!uuidPattern.test(eventId)) {
    return Response.json({ error: "ID acara tidak valid." }, { status: 400 });
  }

  const rawBody = await request.json().catch(() => ({}));
  const parsed = autoBlocksSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Jumlah blok tidak valid." },
      { status: 400 },
    );
  }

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

      const [configRows, prizeRows, allCoupons] = await Promise.all([
        tx
          .select({
            id: eventConfigs.id,
            blockStrategy: eventConfigs.blockStrategy,
          })
          .from(eventConfigs)
          .where(eq(eventConfigs.eventId, eventId))
          .limit(1),
        tx
          .select({ category: prizes.category, quantity: prizes.quantity })
          .from(prizes)
          .where(eq(prizes.eventId, eventId)),
        tx
          .select({
            id: coupons.id,
            couponNumber: coupons.couponNumber,
            normalizedNumber: coupons.normalizedNumber,
            status: coupons.status,
            blockKey: coupons.blockKey,
          })
          .from(coupons)
          .where(eq(coupons.eventId, eventId)),
      ]);

      const hybridCategories = new Set(
        getHybridCategories(configRows[0]?.blockStrategy),
      );
      const hybridPrizeSlots = prizeRows.reduce((sum, prize) => {
        const normalizedCategory = (prize.category ?? "")
          .trim()
          .toLocaleUpperCase("en-US");
        return hybridCategories.has(normalizedCategory)
          ? sum + prize.quantity
          : sum;
      }, 0);

      const activeCoupons = allCoupons.filter((c) => c.status === "ACTIVE");
      const inactiveCount = allCoupons.length - activeCoupons.length;

      const resolvedBlockCount = parsed.data.blockCount ?? hybridPrizeSlots;
      if (!resolvedBlockCount || resolvedBlockCount < 1) {
        return { kind: "NO_HYBRID_SLOTS" } as const;
      }

      const distribution = computeBalancedBlockAssignments(
        activeCoupons,
        resolvedBlockCount,
      );

      const preview = {
        activeCount: distribution.activeCount,
        inactiveCount,
        hybridPrizeSlots,
        blockCount: distribution.blockCount,
        minPerBlock: distribution.minPerBlock,
        maxPerBlock: distribution.maxPerBlock,
        blocks: distribution.blocks,
      };

      if (parsed.data.dryRun) {
        return { kind: "PREVIEW", preview } as const;
      }

      // Group coupon IDs by assigned blockKey for fast batched SQL updates
      const idsByBlock = new Map<string, string[]>();
      for (const item of distribution.assignments) {
        const list = idsByBlock.get(item.blockKey) ?? [];
        list.push(item.id);
        idsByBlock.set(item.blockKey, list);
      }

      const now = new Date();
      for (const [blockKey, ids] of idsByBlock.entries()) {
        for (let offset = 0; offset < ids.length; offset += 500) {
          const batch = ids.slice(offset, offset + 500);
          await tx
            .update(coupons)
            .set({ blockKey, updatedAt: now })
            .where(and(eq(coupons.eventId, eventId), inArray(coupons.id, batch)));
        }
      }

      // Clear blockKey on INACTIVE / DISQUALIFIED coupons so dead coupons never pollute blocks
      if (inactiveCount > 0) {
        await tx
          .update(coupons)
          .set({ blockKey: null, updatedAt: now })
          .where(
            and(eq(coupons.eventId, eventId), ne(coupons.status, "ACTIVE")),
          );
      }

      // Persist autoSyncBlocks preference (defaults to true when applying auto-blocks)
      if (configRows[0]?.id) {
        const existingStrategy =
          configRows[0].blockStrategy &&
          typeof configRows[0].blockStrategy === "object"
            ? configRows[0].blockStrategy
            : {};
        const nextAutoSync = parsed.data.autoSyncBlocks ?? true;
        await tx
          .update(eventConfigs)
          .set({
            blockStrategy: {
              ...existingStrategy,
              autoSyncBlocks: nextAutoSync,
              autoBlockCount: distribution.blockCount,
            },
            updatedAt: now,
          })
          .where(eq(eventConfigs.id, configRows[0].id));
      }

      await tx.insert(auditLogs).values({
        eventId,
        actorId: authorization.actor.id,
        action: "COUPONS_AUTO_BLOCKS_DISTRIBUTED",
        entityType: "event",
        entityId: eventId,
        afterJson: {
          activeCount: distribution.activeCount,
          inactiveCount,
          hybridPrizeSlots,
          blockCount: distribution.blockCount,
          minPerBlock: distribution.minPerBlock,
          maxPerBlock: distribution.maxPerBlock,
        },
      });

      return { kind: "APPLIED", preview } as const;
    });

    if (outcome.kind === "NOT_FOUND") {
      return Response.json({ error: "Acara tidak ditemukan." }, { status: 404 });
    }
    if (outcome.kind === "NOT_EDITABLE") {
      return Response.json(
        { error: "Pembagian blok hanya dapat diubah sebelum acara dikunci." },
        { status: 409 },
      );
    }
    if (outcome.kind === "NO_HYBRID_SLOTS") {
      return Response.json(
        {
          error:
            "Belum ada hadiah kategori Hybrid/Hiburan yang terdaftar. Tambahkan hadiah terlebih dahulu atau masukkan jumlah blok secara manual.",
        },
        { status: 400 },
      );
    }
    if (outcome.kind === "PREVIEW") {
      return Response.json({ preview: outcome.preview });
    }

    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/events/${eventId}/coupons`);
    return Response.json({ success: true, preview: outcome.preview });
  } catch (error) {
    if (error instanceof CouponBlockError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}

