import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  auditLogs,
  couponImportRows,
  couponImports,
  coupons,
  events,
} from "@/db/schema";
import { authorizeCoupons } from "@/features/coupons/api-auth";
import {
  CouponFileError,
  extractCandidateNormalizedNumbers,
  inferCouponColumnMapping,
  parseCouponFile,
  validateCouponRows,
  type CouponColumnMapping,
  type CouponImportOptions,
} from "@/features/coupons/import-file";
import { db } from "@/lib/db";

export const runtime = "nodejs";

const uuidSchema = z.uuid();
const mappingSchema = z
  .object({
    couponNumber: z.string().trim().min(1).max(100),
    holderName: z.string().trim().max(100).optional(),
    phone: z.string().trim().max(100).optional(),
    email: z.string().trim().max(100).optional(),
    blockKey: z.string().trim().max(100).optional(),
    status: z.string().trim().max(100).optional(),
    notes: z.string().trim().max(100).optional(),
  })
  .strict();

const blockModeSchema = z.enum(["none", "column", "automatic"]);
const maxFileSize = 4 * 1024 * 1024;

function isEditableStatus(status: string) {
  return status === "DRAFT" || status === "READY";
}

function previewRows(
  rows: ReturnType<typeof validateCouponRows>,
  isValid: boolean,
) {
  return rows
    .filter((row) => row.isValid === isValid)
    .slice(0, isValid ? 20 : 100)
    .map((row) => ({
      rowNumber: row.rowNumber,
      couponNumber: row.couponNumber,
      holderName: row.holderName,
      blockKey: row.blockKey,
      couponStatus: row.couponStatus,
      errors: row.errors,
    }));
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ eventId: string }> },
) {
  const authorization = await authorizeCoupons("manage");
  if (authorization.response) {
    return authorization.response;
  }

  const { eventId } = await params;
  if (!uuidSchema.safeParse(eventId).success) {
    return Response.json({ error: "ID acara tidak valid." }, { status: 400 });
  }
  if (!request.headers.get("content-type")?.includes("multipart/form-data")) {
    return Response.json(
      { error: "Kirim file menggunakan multipart/form-data." },
      { status: 415 },
    );
  }

  const formData = await request.formData();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return Response.json(
      { error: "Pilih file CSV atau XLSX." },
      { status: 400 },
    );
  }
  if (file.size > maxFileSize) {
    return Response.json(
      { error: "Ukuran file maksimal 4 MB." },
      { status: 413 },
    );
  }

  const [event] = await db
    .select({ id: events.id, status: events.status })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  if (!event) {
    return Response.json({ error: "Acara tidak ditemukan." }, { status: 404 });
  }
  if (!isEditableStatus(event.status)) {
    return Response.json(
      { error: "Kupon tidak dapat diubah setelah acara dikunci." },
      { status: 409 },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  let parsedFile: Awaited<ReturnType<typeof parseCouponFile>>;
  try {
    parsedFile = await parseCouponFile(file.name, buffer);
  } catch (error) {
    if (error instanceof CouponFileError) {
      return Response.json({ error: error.message }, { status: 422 });
    }
    throw error;
  }

  if (formData.get("inspect") === "true") {
    return Response.json({
      headers: parsedFile.headers,
      defaultMapping: inferCouponColumnMapping(parsedFile.headers),
      totalRows: parsedFile.rows.length,
    });
  }

  let rawMapping: unknown;
  try {
    rawMapping = JSON.parse(String(formData.get("mapping") ?? ""));
  } catch {
    return Response.json(
      { error: "Pemetaan kolom tidak valid." },
      { status: 400 },
    );
  }
  const mappingResult = mappingSchema.safeParse(rawMapping);
  const blockModeResult = blockModeSchema.safeParse(formData.get("blockMode"));
  const blockSizeResult = z.coerce
    .number()
    .int()
    .min(1)
    .max(1_000_000)
    .safeParse(formData.get("blockSize") ?? "1000");

  if (!mappingResult.success || !blockModeResult.success) {
    return Response.json(
      { error: "Pemetaan kolom atau metode blok tidak valid." },
      { status: 400 },
    );
  }

  const mapping: CouponColumnMapping = {
    couponNumber: mappingResult.data.couponNumber,
    ...(mappingResult.data.holderName
      ? { holderName: mappingResult.data.holderName }
      : {}),
    ...(mappingResult.data.phone ? { phone: mappingResult.data.phone } : {}),
    ...(mappingResult.data.email ? { email: mappingResult.data.email } : {}),
    ...(mappingResult.data.blockKey
      ? { blockKey: mappingResult.data.blockKey }
      : {}),
    ...(mappingResult.data.status ? { status: mappingResult.data.status } : {}),
    ...(mappingResult.data.notes ? { notes: mappingResult.data.notes } : {}),
  };
  const expandRanges = formData.get("expandRanges") !== "false";
  const options: CouponImportOptions = {
    mapping,
    blockMode: blockModeResult.data,
    blockSize: blockSizeResult.success ? blockSizeResult.data : 1_000,
    expandRanges,
  };
  if (
    !parsedFile.headers.includes(mapping.couponNumber) ||
    Object.values(mapping).some(
      (header) => header && !parsedFile.headers.includes(header),
    ) ||
    (options.blockMode === "column" && !mapping.blockKey)
  ) {
    return Response.json(
      { error: "Pilih kolom kupon dan blok yang tersedia pada file." },
      { status: 400 },
    );
  }
  if (options.blockMode === "automatic" && !blockSizeResult.success) {
    return Response.json(
      { error: "Ukuran blok otomatis harus antara 1 dan 1.000.000." },
      { status: 400 },
    );
  }

  const filename = file.name.replace(/[\\/\0-\x1f]/g, "_").slice(-255);
  const checksum = createHash("sha256").update(buffer).digest("hex");
  const outcome = await db.transaction(async (tx) => {
    const [lockedEvent] = await tx
      .select({ id: events.id, status: events.status })
      .from(events)
      .where(eq(events.id, eventId))
      .for("update")
      .limit(1);

    if (!lockedEvent) {
      return { kind: "NOT_FOUND" } as const;
    }
    if (!isEditableStatus(lockedEvent.status)) {
      return { kind: "NOT_EDITABLE" } as const;
    }

    const candidateNumbers = extractCandidateNormalizedNumbers(
      parsedFile.rows,
      options,
    );
    const existingNumbers = new Set<string>();
    for (let offset = 0; offset < candidateNumbers.length; offset += 1000) {
      const batch = candidateNumbers.slice(offset, offset + 1000);
      const existingRows = await tx
        .select({ number: coupons.normalizedNumber })
        .from(coupons)
        .where(
          and(
            eq(coupons.eventId, eventId),
            inArray(coupons.normalizedNumber, batch),
          ),
        );
      for (const row of existingRows) {
        existingNumbers.add(row.number);
      }
    }
    const validatedRows = validateCouponRows(
      parsedFile.rows,
      options,
      existingNumbers,
    );
    const validRows = validatedRows.filter((row) => row.isValid);
    const invalidRows = validatedRows.length - validRows.length;
    const activeValidRows = validRows.filter(
      (row) => row.couponStatus === "ACTIVE",
    ).length;
    const inactiveValidRows = validRows.length - activeValidRows;
    const status = invalidRows === 0 ? "VALID" : "INVALID";
    const errorCounts = new Map<string, number>();
    for (const row of validatedRows) {
      for (const error of row.errors) {
        errorCounts.set(error, (errorCounts.get(error) ?? 0) + 1);
      }
    }

    const [createdImport] = await tx
      .insert(couponImports)
      .values({
        eventId,
        filename,
        status,
        totalRows: validatedRows.length,
        validRows: validRows.length,
        invalidRows,
        checksum,
        validationReport: {
          blockMode: options.blockMode,
          blockSize:
            options.blockMode === "automatic" ? options.blockSize : null,
          errorCounts: Object.fromEntries(errorCounts),
        },
        createdBy: authorization.actor.id,
      })
      .returning();

    for (let offset = 0; offset < validatedRows.length; offset += 500) {
      const batch = validatedRows.slice(offset, offset + 500);
      await tx.insert(couponImportRows).values(
        batch.map((row, idx) => ({
          importId: createdImport.id,
          rowNumber: offset + idx + 1,
          couponNumber: row.couponNumber,
          normalizedNumber: row.normalizedNumber,
          holderName: row.holderName,
          phone: row.phone,
          email: row.email,
          blockKey: row.blockKey,
          metadata: row.metadata,
          errors: row.errors,
          isValid: row.isValid,
        })),
      );
    }

    await tx.insert(auditLogs).values({
      eventId,
      actorId: authorization.actor.id,
      action: "COUPON_IMPORT_VALIDATED",
      entityType: "coupon_import",
      entityId: createdImport.id,
      afterJson: {
        filename,
        checksum,
        totalRows: validatedRows.length,
        validRows: validRows.length,
        invalidRows,
        status,
      },
    });

      return {
        kind: "CREATED",
        importId: createdImport.id,
        status,
        totalRows: validatedRows.length,
        validRows: validRows.length,
        activeRows: activeValidRows,
        inactiveRows: inactiveValidRows,
        firstCoupon: validRows[0]?.couponNumber ?? null,
        lastCoupon: validRows.at(-1)?.couponNumber ?? null,
        invalidRows,
        validPreview: previewRows(validatedRows, true),
        inactivePreview: validRows
          .filter((r) => r.couponStatus === "INACTIVE")
          .slice(0, 8)
          .map((row, idx) => ({
            rowNumber: idx + 1,
            couponNumber: row.couponNumber,
            holderName: row.holderName,
            blockKey: row.blockKey,
            couponStatus: row.couponStatus,
            errors: row.errors,
          })),
        invalidPreview: previewRows(validatedRows, false),
        errorCounts: Object.fromEntries(errorCounts),
      } as const;
  });

  if (outcome.kind === "NOT_FOUND") {
    return Response.json({ error: "Acara tidak ditemukan." }, { status: 404 });
  }
  if (outcome.kind === "NOT_EDITABLE") {
    return Response.json(
      { error: "Kupon tidak dapat diubah setelah acara dikunci." },
      { status: 409 },
    );
  }

  revalidatePath(`/events/${eventId}`);
  revalidatePath(`/events/${eventId}/coupons`);
  return Response.json(outcome, { status: 201 });
}
