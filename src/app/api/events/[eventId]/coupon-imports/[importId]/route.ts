import { and, asc, desc, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import {
  auditLogs,
  couponImportRows,
  couponImports,
  events,
} from "@/db/schema";
import { authorizeCoupons } from "@/features/coupons/api-auth";
import { db } from "@/lib/db";

type RouteContext = {
  params: Promise<{ eventId: string; importId: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function GET(_request: Request, { params }: RouteContext) {
  const authorization = await authorizeCoupons("manage");
  if (authorization.response) {
    return authorization.response;
  }

  const { eventId, importId } = await params;
  if (!uuidPattern.test(eventId) || !uuidPattern.test(importId)) {
    return Response.json({ error: "ID import tidak valid." }, { status: 400 });
  }

  const [importRows] = await db
    .select()
    .from(couponImports)
    .where(
      and(eq(couponImports.id, importId), eq(couponImports.eventId, eventId)),
    )
    .limit(1);
  if (!importRows) {
    return Response.json(
      { error: "Data import tidak ditemukan." },
      { status: 404 },
    );
  }

  const [
    validRows,
    inactiveSampleRows,
    invalidRows,
    firstValidRow,
    lastValidRow,
    statusSplitRow,
  ] = await Promise.all([
    db
      .select({
        rowNumber: couponImportRows.rowNumber,
        couponNumber: couponImportRows.couponNumber,
        holderName: couponImportRows.holderName,
        blockKey: couponImportRows.blockKey,
        metadata: couponImportRows.metadata,
      })
      .from(couponImportRows)
      .where(
        and(
          eq(couponImportRows.importId, importId),
          eq(couponImportRows.isValid, true),
        ),
      )
      .orderBy(asc(couponImportRows.rowNumber))
      .limit(20),
    db
      .select({
        rowNumber: couponImportRows.rowNumber,
        couponNumber: couponImportRows.couponNumber,
        holderName: couponImportRows.holderName,
        blockKey: couponImportRows.blockKey,
        metadata: couponImportRows.metadata,
      })
      .from(couponImportRows)
      .where(
        and(
          eq(couponImportRows.importId, importId),
          eq(couponImportRows.isValid, true),
          sql`${couponImportRows.metadata}->>'importStatus' = 'INACTIVE'`,
        ),
      )
      .orderBy(asc(couponImportRows.rowNumber))
      .limit(8),
    db
      .select({
        rowNumber: couponImportRows.rowNumber,
        couponNumber: couponImportRows.couponNumber,
        holderName: couponImportRows.holderName,
        blockKey: couponImportRows.blockKey,
        errors: couponImportRows.errors,
      })
      .from(couponImportRows)
      .where(
        and(
          eq(couponImportRows.importId, importId),
          eq(couponImportRows.isValid, false),
        ),
      )
      .orderBy(asc(couponImportRows.rowNumber))
      .limit(100),
    db
      .select({ couponNumber: couponImportRows.couponNumber })
      .from(couponImportRows)
      .where(
        and(
          eq(couponImportRows.importId, importId),
          eq(couponImportRows.isValid, true),
        ),
      )
      .orderBy(asc(couponImportRows.rowNumber))
      .limit(1),
    db
      .select({ couponNumber: couponImportRows.couponNumber })
      .from(couponImportRows)
      .where(
        and(
          eq(couponImportRows.importId, importId),
          eq(couponImportRows.isValid, true),
        ),
      )
      .orderBy(desc(couponImportRows.rowNumber))
      .limit(1),
    db
      .select({
        inactiveCount: sql<number>`count(*) filter (where ${couponImportRows.metadata}->>'importStatus' = 'INACTIVE')`,
      })
      .from(couponImportRows)
      .where(
        and(
          eq(couponImportRows.importId, importId),
          eq(couponImportRows.isValid, true),
        ),
      ),
  ]);

  const inactiveCount = Number(statusSplitRow[0]?.inactiveCount ?? 0);
  const activeCount = Math.max(0, importRows.validRows - inactiveCount);

  const mapRowStatus = (row: {
    rowNumber: number;
    couponNumber: string;
    holderName: string | null;
    blockKey: string | null;
    metadata: Record<string, unknown> | null;
  }) => ({
    rowNumber: row.rowNumber,
    couponNumber: row.couponNumber,
    holderName: row.holderName,
    blockKey: row.blockKey,
    couponStatus:
      row.metadata?.importStatus === "INACTIVE"
        ? ("INACTIVE" as const)
        : ("ACTIVE" as const),
  });

  const rawErrorCounts = importRows.validationReport?.errorCounts;
  const errorCounts =
    rawErrorCounts && typeof rawErrorCounts === "object"
      ? Object.fromEntries(
          Object.entries(rawErrorCounts).filter(
            (entry): entry is [string, number] => typeof entry[1] === "number",
          ),
        )
      : {};

  return Response.json({
    importId,
    filename: importRows.filename,
    status: importRows.status,
    totalRows: importRows.totalRows,
    validRows: importRows.validRows,
    activeRows: activeCount,
    inactiveRows: inactiveCount,
    firstCoupon: firstValidRow[0]?.couponNumber ?? null,
    lastCoupon: lastValidRow[0]?.couponNumber ?? null,
    invalidRows: importRows.invalidRows,
    errorCounts,
    validationReport: importRows.validationReport,
    validPreview: validRows.map(mapRowStatus),
    inactivePreview: inactiveSampleRows.map(mapRowStatus),
    invalidPreview: invalidRows,
  });
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const authorization = await authorizeCoupons("manage");
  if (authorization.response) {
    return authorization.response;
  }

  const { eventId, importId } = await params;
  if (!uuidPattern.test(eventId) || !uuidPattern.test(importId)) {
    return Response.json({ error: "ID import tidak valid." }, { status: 400 });
  }

  const outcome = await db.transaction(async (tx) => {
    const [event] = await tx
      .select({ id: events.id, status: events.status })
      .from(events)
      .where(eq(events.id, eventId))
      .for("update")
      .limit(1);
    if (!event) {
      return "NOT_FOUND" as const;
    }
    if (event.status !== "DRAFT" && event.status !== "READY") {
      return "NOT_EDITABLE" as const;
    }

    const [importRecord] = await tx
      .select()
      .from(couponImports)
      .where(
        and(eq(couponImports.id, importId), eq(couponImports.eventId, eventId)),
      )
      .for("update")
      .limit(1);
    if (!importRecord) {
      return "IMPORT_NOT_FOUND" as const;
    }
    if (importRecord.status === "CANCELLED") {
      return "ALREADY_CANCELLED" as const;
    }
    if (importRecord.status === "IMPORTED") {
      return "ALREADY_IMPORTED" as const;
    }
    if (importRecord.status !== "VALID" && importRecord.status !== "INVALID") {
      return "NOT_CANCELLABLE" as const;
    }

    await tx
      .update(couponImports)
      .set({ status: "CANCELLED", completedAt: new Date() })
      .where(eq(couponImports.id, importId));
    await tx
      .delete(couponImportRows)
      .where(eq(couponImportRows.importId, importId));
    await tx.insert(auditLogs).values({
      eventId,
      actorId: authorization.actor.id,
      action: "COUPON_IMPORT_CANCELLED",
      entityType: "coupon_import",
      entityId: importId,
      beforeJson: { status: importRecord.status },
      afterJson: { status: "CANCELLED" },
    });

    return "CANCELLED" as const;
  });

  if (outcome === "NOT_FOUND") {
    return Response.json({ error: "Acara tidak ditemukan." }, { status: 404 });
  }
  if (outcome === "IMPORT_NOT_FOUND") {
    return Response.json(
      { error: "Data import tidak ditemukan." },
      { status: 404 },
    );
  }
  if (outcome === "NOT_EDITABLE") {
    return Response.json(
      { error: "Import tidak dapat dibatalkan setelah acara dikunci." },
      { status: 409 },
    );
  }
  if (outcome === "ALREADY_IMPORTED" || outcome === "NOT_CANCELLABLE") {
    return Response.json(
      { error: "Import ini sudah tidak dapat dibatalkan." },
      { status: 409 },
    );
  }

  revalidatePath(`/events/${eventId}`);
  revalidatePath(`/events/${eventId}/coupons`);
  return Response.json({
    success: true,
    alreadyCancelled: outcome === "ALREADY_CANCELLED",
  });
}
