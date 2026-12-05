import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auditLogs, coupons, events } from "@/db/schema";
import { authorizeCoupons } from "@/features/coupons/api-auth";
import { rebalanceEventBlocksIfAutoSync } from "@/features/coupons/auto-block-sync";
import {
  buildManualCoupons,
  ManualGenerateError,
  manualGenerateSchema,
} from "@/features/coupons/manual-generate";
import { db } from "@/lib/db";

type RouteContext = { params: Promise<{ eventId: string }> };

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function POST(request: Request, { params }: RouteContext) {
  const authorization = await authorizeCoupons("manage");
  if (authorization.response) return authorization.response;

  const { eventId } = await params;
  if (!uuidPattern.test(eventId)) {
    return Response.json({ error: "ID acara tidak valid." }, { status: 400 });
  }

  const body = (await request.json().catch(() => null)) as {
    dryRun?: boolean;
    input?: unknown;
  } | null;
  const parsed = manualGenerateSchema.safeParse(body?.input);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Input tidak valid." },
      { status: 400 },
    );
  }

  let rows;
  try {
    rows = buildManualCoupons(parsed.data);
  } catch (error) {
    if (error instanceof ManualGenerateError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }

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

    const duplicates: string[] = [];
    for (let offset = 0; offset < rows.length; offset += 1000) {
      const batch = rows.slice(offset, offset + 1000);
      const existing = await tx
        .select({ number: coupons.couponNumber })
        .from(coupons)
        .where(
          and(
            eq(coupons.eventId, eventId),
            inArray(
              coupons.normalizedNumber,
              batch.map((row) => row.normalizedNumber),
            ),
          ),
        );
      duplicates.push(...existing.map(({ number }) => number));
    }

    const preview = {
      total: rows.length,
      first: rows[0]?.couponNumber ?? null,
      last: rows.at(-1)?.couponNumber ?? null,
      sample: rows.slice(0, 8),
      blocks: [...new Set(rows.map((row) => row.blockKey).filter(Boolean))]
        .length,
      duplicateCount: duplicates.length,
      duplicateSample: duplicates.slice(0, 10),
    };

    if (body?.dryRun || duplicates.length > 0) {
      return { kind: "PREVIEW", preview } as const;
    }

    for (let offset = 0; offset < rows.length; offset += 500) {
      await tx.insert(coupons).values(
        rows.slice(offset, offset + 500).map((row) => ({
          eventId,
          couponNumber: row.couponNumber,
          normalizedNumber: row.normalizedNumber,
          holderName: row.holderName,
          blockKey: row.blockKey,
          status: "ACTIVE" as const,
          metadata: { source: "MANUAL" },
        })),
      );
    }
    await tx.insert(auditLogs).values({
      eventId,
      actorId: authorization.actor.id,
      action: "COUPONS_GENERATED_MANUALLY",
      entityType: "event",
      entityId: eventId,
      afterJson: {
        mode: parsed.data.mode,
        total: rows.length,
        first: preview.first,
        last: preview.last,
        blockMode: parsed.data.blockMode,
      },
    });
    await rebalanceEventBlocksIfAutoSync(tx, eventId);
    return { kind: "CREATED", preview } as const;
  });

  if (outcome.kind === "NOT_FOUND") {
    return Response.json({ error: "Acara tidak ditemukan." }, { status: 404 });
  }
  if (outcome.kind === "NOT_EDITABLE") {
    return Response.json(
      { error: "Kupon tidak dapat ditambahkan setelah acara dikunci." },
      { status: 409 },
    );
  }
  if (outcome.kind === "PREVIEW") {
    if (!body?.dryRun) {
      return Response.json(
        {
          error: `${outcome.preview.duplicateCount} nomor kupon sudah terdaftar. Ubah rentang atau daftar nomor.`,
          preview: outcome.preview,
        },
        { status: 409 },
      );
    }
    return Response.json({ preview: outcome.preview });
  }

  revalidatePath(`/events/${eventId}`);
  revalidatePath(`/events/${eventId}/coupons`);
  return Response.json({ success: true, created: outcome.preview.total });
}
