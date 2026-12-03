import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { auditLogs, events, winners } from "@/db/schema";
import { requireRole } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { detectSafeImageFormat } from "@/lib/image-validation";
import { deletePublicImage, uploadPublicImage } from "@/lib/storage";

type RouteContext = {
  params: Promise<{ eventId: string; winnerId: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const MAX_FILE_SIZE = 4 * 1024 * 1024; // 4MB (aman untuk batas payload Vercel)

export async function POST(request: Request, { params }: RouteContext) {
  let actor: Awaited<ReturnType<typeof requireRole>>;
  try {
    actor = await requireRole(["ADMIN", "SUPER_ADMIN", "OPERATOR"]);
  } catch {
    return Response.json(
      { error: "Tidak memiliki izin mengunggah foto dokumentasi." },
      { status: 403 },
    );
  }

  const { eventId, winnerId } = await params;
  if (!uuidPattern.test(eventId) || !uuidPattern.test(winnerId)) {
    return Response.json(
      { error: "ID acara atau ID pemenang tidak valid." },
      { status: 400 },
    );
  }

  const [existingWinner] = await db
    .select({
      id: winners.id,
      photoUrl: winners.photoUrl,
      eventStatus: events.status,
    })
    .from(winners)
    .innerJoin(events, eq(winners.eventId, events.id))
    .where(and(eq(winners.id, winnerId), eq(winners.eventId, eventId)))
    .limit(1);

  if (!existingWinner) {
    return Response.json(
      { error: "Data pemenang tidak ditemukan." },
      { status: 404 },
    );
  }

  if (existingWinner.eventStatus === "ARCHIVED") {
    return Response.json(
      { error: "Acara sudah diarsipkan dan bersifat baca-saja (read-only)." },
      { status: 409 },
    );
  }

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return Response.json(
      { error: "Data unggahan tidak valid." },
      { status: 400 },
    );
  }

  const file = formData.get("file");
  if (!file || !(file instanceof File) || file.size === 0) {
    return Response.json(
      { error: "Pilih file foto pemenang untuk diunggah." },
      { status: 400 },
    );
  }

  if (file.size > MAX_FILE_SIZE) {
    return Response.json(
      { error: "Ukuran file maksimal adalah 4 MB." },
      { status: 400 },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const detected = detectSafeImageFormat(buffer, { allowGif: false });
  if (!detected) {
    return Response.json(
      { error: "Format foto harus berupa file asli JPG, PNG, atau WebP." },
      { status: 400 },
    );
  }

  const filename = `winner-${Date.now()}-${randomBytes(4).toString("hex")}.${detected.ext}`;

  const photoUrl = await uploadPublicImage({
    folder: "winners",
    filename,
    buffer,
    contentType: detected.mime,
  });

  await db.transaction(async (tx) => {
    await tx
      .update(winners)
      .set({ photoUrl })
      .where(eq(winners.id, winnerId));

    await tx.insert(auditLogs).values({
      eventId,
      actorId: actor.id,
      action: "WINNER_PHOTO_UPDATED",
      entityType: "winner",
      entityId: winnerId,
      beforeJson: { photoUrl: existingWinner.photoUrl },
      afterJson: { photoUrl },
    });
  });

  if (existingWinner.photoUrl && existingWinner.photoUrl !== photoUrl) {
    await deletePublicImage(existingWinner.photoUrl);
  }

  return Response.json({ success: true, photoUrl });
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  let actor: Awaited<ReturnType<typeof requireRole>>;
  try {
    actor = await requireRole(["ADMIN", "SUPER_ADMIN", "OPERATOR"]);
  } catch {
    return Response.json(
      { error: "Tidak memiliki izin menghapus foto dokumentasi." },
      { status: 403 },
    );
  }

  const { eventId, winnerId } = await params;
  if (!uuidPattern.test(eventId) || !uuidPattern.test(winnerId)) {
    return Response.json(
      { error: "ID acara atau ID pemenang tidak valid." },
      { status: 400 },
    );
  }

  const [existing] = await db
    .select({
      id: winners.id,
      photoUrl: winners.photoUrl,
      eventStatus: events.status,
    })
    .from(winners)
    .innerJoin(events, eq(winners.eventId, events.id))
    .where(and(eq(winners.id, winnerId), eq(winners.eventId, eventId)))
    .limit(1);

  if (!existing) {
    return Response.json(
      { error: "Data pemenang tidak ditemukan." },
      { status: 404 },
    );
  }

  if (existing.eventStatus === "ARCHIVED") {
    return Response.json(
      { error: "Acara sudah diarsipkan dan bersifat baca-saja (read-only)." },
      { status: 409 },
    );
  }

  await db.transaction(async (tx) => {
    await tx
      .update(winners)
      .set({ photoUrl: null })
      .where(and(eq(winners.id, winnerId), eq(winners.eventId, eventId)));

    await tx.insert(auditLogs).values({
      eventId,
      actorId: actor.id,
      action: "WINNER_PHOTO_REMOVED",
      entityType: "winner",
      entityId: winnerId,
      beforeJson: { photoUrl: existing.photoUrl },
      afterJson: { photoUrl: null },
    });
  });

  await deletePublicImage(existing.photoUrl);

  return Response.json({ success: true, photoUrl: null });
}
