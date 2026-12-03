import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auditLogs, events } from "@/db/schema";
import { requireRole } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { detectSafeImageFormat } from "@/lib/image-validation";
import { deletePublicImage, uploadPublicImage } from "@/lib/storage";

type RouteContext = {
  params: Promise<{ eventId: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const MAX_FILE_SIZE = 4 * 1024 * 1024; // 4 MB

export async function POST(request: Request, { params }: RouteContext) {
  let actor: Awaited<ReturnType<typeof requireRole>>;
  try {
    actor = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  } catch {
    return Response.json(
      { error: "Tidak memiliki izin mengunggah logo acara." },
      { status: 403 },
    );
  }

  const { eventId } = await params;
  if (!uuidPattern.test(eventId)) {
    return Response.json({ error: "ID acara tidak valid." }, { status: 400 });
  }

  const [event] = await db
    .select({ id: events.id, status: events.status, logoUrl: events.logoUrl })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);

  if (!event) {
    return Response.json({ error: "Acara tidak ditemukan." }, { status: 404 });
  }
  if (event.status !== "DRAFT" && event.status !== "READY") {
    return Response.json(
      { error: "Logo acara hanya dapat diubah sebelum acara dikunci." },
      { status: 409 },
    );
  }

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  if (!file || !(file instanceof File) || file.size === 0) {
    return Response.json(
      { error: "Pilih file logo (JPG, PNG, atau WebP)." },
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
      { error: "Format logo harus berupa file asli JPG, PNG, atau WebP." },
      { status: 400 },
    );
  }

  const filename = `logo-${Date.now()}-${randomBytes(4).toString("hex")}.${detected.ext}`;
  const logoUrl = await uploadPublicImage({
    folder: "logos",
    filename,
    buffer,
    contentType: detected.mime,
  });

  await db.transaction(async (tx) => {
    await tx
      .update(events)
      .set({ logoUrl, updatedAt: new Date() })
      .where(eq(events.id, eventId));
    await tx.insert(auditLogs).values({
      eventId,
      actorId: actor.id,
      action: "EVENT_LOGO_UPDATED",
      entityType: "event",
      entityId: eventId,
      beforeJson: { logoUrl: event.logoUrl },
      afterJson: { logoUrl },
    });
  });

  if (event.logoUrl && event.logoUrl !== logoUrl) {
    await deletePublicImage(event.logoUrl);
  }

  revalidatePath(`/events/${eventId}`);
  revalidatePath(`/events/${eventId}/settings`);
  return Response.json({ success: true, logoUrl });
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  let actor: Awaited<ReturnType<typeof requireRole>>;
  try {
    actor = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  } catch {
    return Response.json(
      { error: "Tidak memiliki izin menghapus logo acara." },
      { status: 403 },
    );
  }

  const { eventId } = await params;
  if (!uuidPattern.test(eventId)) {
    return Response.json({ error: "ID acara tidak valid." }, { status: 400 });
  }

  const [event] = await db
    .select({ id: events.id, status: events.status, logoUrl: events.logoUrl })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);

  if (!event) {
    return Response.json({ error: "Acara tidak ditemukan." }, { status: 404 });
  }
  if (event.status !== "DRAFT" && event.status !== "READY") {
    return Response.json(
      { error: "Logo acara hanya dapat diubah sebelum acara dikunci." },
      { status: 409 },
    );
  }

  await db.transaction(async (tx) => {
    await tx
      .update(events)
      .set({ logoUrl: null, updatedAt: new Date() })
      .where(eq(events.id, eventId));
    await tx.insert(auditLogs).values({
      eventId,
      actorId: actor.id,
      action: "EVENT_LOGO_REMOVED",
      entityType: "event",
      entityId: eventId,
      beforeJson: { logoUrl: event.logoUrl },
      afterJson: { logoUrl: null },
    });
  });

  await deletePublicImage(event.logoUrl);
  revalidatePath(`/events/${eventId}`);
  revalidatePath(`/events/${eventId}/settings`);
  return Response.json({ success: true, logoUrl: null });
}

