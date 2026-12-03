import { and, eq } from "drizzle-orm";
import { requireRole } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { winners } from "@/db/schema";
import { deletePublicImage, uploadPublicImage } from "@/lib/storage";

type RouteContext = {
  params: Promise<{ eventId: string; winnerId: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const allowedMimeTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);
const MAX_FILE_SIZE = 4 * 1024 * 1024; // 4MB (aman untuk batas payload Vercel)

export async function POST(request: Request, { params }: RouteContext) {
  try {
    await requireRole(["ADMIN", "SUPER_ADMIN", "OPERATOR"]);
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

  // Ensure winner exists and belongs to this event
  const [existingWinner] = await db
    .select({ id: winners.id })
    .from(winners)
    .where(and(eq(winners.id, winnerId), eq(winners.eventId, eventId)))
    .limit(1);

  if (!existingWinner) {
    return Response.json(
      { error: "Data pemenang tidak ditemukan." },
      { status: 404 },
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
  if (!file || !(file instanceof File)) {
    return Response.json(
      { error: "Pilih file foto pemenang untuk diunggah." },
      { status: 400 },
    );
  }

  if (file.size > MAX_FILE_SIZE) {
    return Response.json(
      { error: "Ukuran file maksimal adalah 4MB." },
      { status: 400 },
    );
  }

  if (!allowedMimeTypes.has(file.type)) {
    return Response.json(
      { error: "Format foto harus JPG, PNG, atau WebP." },
      { status: 400 },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const extension =
    file.name.split(".").pop()?.toLowerCase() ||
    file.type.split("/")[1] ||
    "webp";
  const sanitizedExt = extension.replace(/[^a-z0-9]/g, "");
  const filename = `winner-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${sanitizedExt}`;

  const photoUrl = await uploadPublicImage({
    folder: "winners",
    filename,
    buffer,
    contentType: file.type,
  });

  await db
    .update(winners)
    .set({ photoUrl })
    .where(eq(winners.id, winnerId));

  return Response.json({ success: true, photoUrl });
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  try {
    await requireRole(["ADMIN", "SUPER_ADMIN", "OPERATOR"]);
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
    .select({ photoUrl: winners.photoUrl })
    .from(winners)
    .where(and(eq(winners.id, winnerId), eq(winners.eventId, eventId)))
    .limit(1);

  await db
    .update(winners)
    .set({ photoUrl: null })
    .where(and(eq(winners.id, winnerId), eq(winners.eventId, eventId)));

  await deletePublicImage(existing?.photoUrl);

  return Response.json({ success: true, photoUrl: null });
}

