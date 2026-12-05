import { and, asc, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import {
  auditLogs,
  couponImportRows,
  couponImports,
  coupons,
  events,
} from "@/db/schema";
import { authorizeCoupons } from "@/features/coupons/api-auth";
import { rebalanceEventBlocksIfAutoSync } from "@/features/coupons/auto-block-sync";
import { db } from "@/lib/db";

type RouteContext = {
  params: Promise<{ eventId: string; importId: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function POST(_request: Request, { params }: RouteContext) {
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
      return { kind: "NOT_FOUND" } as const;
    }
    if (event.status !== "DRAFT" && event.status !== "READY") {
      return { kind: "NOT_EDITABLE" } as const;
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
      return { kind: "IMPORT_NOT_FOUND" } as const;
    }
    if (importRecord.status === "IMPORTED") {
      return {
        kind: "ALREADY_IMPORTED",
        importedRows: importRecord.validRows,
      } as const;
    }
    if (importRecord.status !== "VALID" && importRecord.status !== "INVALID") {
      return { kind: "NOT_CONFIRMABLE" } as const;
    }

    const validRows = await tx
      .select()
      .from(couponImportRows)
      .where(
        and(
          eq(couponImportRows.importId, importId),
          eq(couponImportRows.isValid, true),
        ),
      )
      .orderBy(asc(couponImportRows.rowNumber));
    if (validRows.length === 0) {
      return { kind: "NO_VALID_ROWS" } as const;
    }

    const normalizedNumbers = validRows.map((row) => row.normalizedNumber);
    const existing = await tx
      .select({ number: coupons.normalizedNumber })
      .from(coupons)
      .where(
        and(
          eq(coupons.eventId, eventId),
          inArray(coupons.normalizedNumber, normalizedNumbers),
        ),
      );
    if (existing.length > 0) {
      return {
        kind: "DUPLICATES_ADDED",
        duplicates: existing.length,
      } as const;
    }

    for (let offset = 0; offset < validRows.length; offset += 500) {
      const batch = validRows.slice(offset, offset + 500);
      await tx.insert(coupons).values(
        batch.map((row) => {
          const meta = row.metadata as Record<string, unknown> | null;
          const status =
            meta?.importStatus === "INACTIVE"
              ? ("INACTIVE" as const)
              : ("ACTIVE" as const);
          return {
            eventId,
            couponNumber: row.couponNumber,
            normalizedNumber: row.normalizedNumber,
            holderName: row.holderName,
            phone: row.phone,
            email: row.email,
            blockKey: status === "INACTIVE" ? null : row.blockKey,
            status,
            sourceImportId: importId,
            metadata: row.metadata,
          };
        }),
      );
    }

    const now = new Date();
    await tx
      .update(couponImports)
      .set({ status: "IMPORTED", completedAt: now })
      .where(eq(couponImports.id, importId));
    await tx
      .delete(couponImportRows)
      .where(eq(couponImportRows.importId, importId));
    await tx.insert(auditLogs).values({
      eventId,
      actorId: authorization.actor.id,
      action: "COUPONS_IMPORTED",
      entityType: "coupon_import",
      entityId: importId,
      beforeJson: {
        status: importRecord.status,
        validRows: importRecord.validRows,
        invalidRows: importRecord.invalidRows,
      },
      afterJson: {
        status: "IMPORTED",
        importedRows: validRows.length,
        invalidRows: importRecord.invalidRows,
      },
    });

    await rebalanceEventBlocksIfAutoSync(tx, eventId);

    return { kind: "IMPORTED", importedRows: validRows.length } as const;
  });

  if (outcome.kind === "NOT_FOUND") {
    return Response.json({ error: "Acara tidak ditemukan." }, { status: 404 });
  }
  if (outcome.kind === "IMPORT_NOT_FOUND") {
    return Response.json(
      { error: "Data import tidak ditemukan." },
      { status: 404 },
    );
  }
  if (outcome.kind === "NOT_EDITABLE") {
    return Response.json(
      { error: "Kupon tidak dapat diimport setelah acara dikunci." },
      { status: 409 },
    );
  }
  if (outcome.kind === "NOT_CONFIRMABLE" || outcome.kind === "NO_VALID_ROWS") {
    return Response.json(
      {
        error:
          outcome.kind === "NO_VALID_ROWS"
            ? "Tidak ada kupon valid untuk disimpan."
            : "Status import belum dapat dikonfirmasi.",
      },
      { status: 409 },
    );
  }
  if (outcome.kind === "DUPLICATES_ADDED") {
    return Response.json(
      {
        error:
          "Ada nomor kupon yang baru terdaftar sejak preview dibuat. Batalkan preview ini lalu unggah file kembali.",
        duplicates: outcome.duplicates,
      },
      { status: 409 },
    );
  }

  revalidatePath(`/events/${eventId}`);
  revalidatePath(`/events/${eventId}/coupons`);
  if (outcome.kind === "ALREADY_IMPORTED") {
    return Response.json({
      success: true,
      alreadyImported: true,
      importedRows: outcome.importedRows,
    });
  }
  return Response.json({ success: true, importedRows: outcome.importedRows });
}
