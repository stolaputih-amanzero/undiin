import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auditLogs, eventConfigs, events } from "@/db/schema";
import { detectSafeAudioFormat } from "@/lib/audio-validation";
import { requireRole } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { deletePublicImage, uploadPublicImage } from "@/lib/storage";

type RouteContext = {
  params: Promise<{ eventId: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const MAX_AUDIO_SIZE = 10 * 1024 * 1024; // 10 MB

type AudioSlot = "rolling" | "lock" | "fanfare";

const SLOT_FIELD_MAP: Record<
  AudioSlot,
  "rollingAudioUrl" | "lockAudioUrl" | "fanfareAudioUrl"
> = {
  rolling: "rollingAudioUrl",
  lock: "lockAudioUrl",
  fanfare: "fanfareAudioUrl",
};

function parseSlot(value: unknown): AudioSlot | null {
  if (value === "rolling" || value === "lock" || value === "fanfare") {
    return value;
  }
  return null;
}

export async function POST(request: Request, { params }: RouteContext) {
  let actor: Awaited<ReturnType<typeof requireRole>>;
  try {
    actor = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  } catch {
    return Response.json(
      { error: "Tidak memiliki izin mengunggah audio panggung." },
      { status: 403 },
    );
  }

  const { eventId } = await params;
  if (!uuidPattern.test(eventId)) {
    return Response.json({ error: "ID acara tidak valid." }, { status: 400 });
  }

  const [event] = await db
    .select({ id: events.id, status: events.status })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);

  if (!event) {
    return Response.json({ error: "Acara tidak ditemukan." }, { status: 404 });
  }
  if (event.status === "COMPLETED" || event.status === "ARCHIVED") {
    return Response.json(
      { error: "Audio panggung tidak dapat diubah setelah acara selesai." },
      { status: 409 },
    );
  }

  const formData = await request.formData().catch(() => null);
  const slot = parseSlot(formData?.get("slot"));
  if (!slot) {
    return Response.json(
      { error: "Slot audio tidak valid (pilih rolling, lock, atau fanfare)." },
      { status: 400 },
    );
  }

  const file = formData?.get("file");
  if (!file || !(file instanceof File) || file.size === 0) {
    return Response.json(
      { error: "Pilih file audio (MP3, WAV, OGG, atau M4A)." },
      { status: 400 },
    );
  }
  if (file.size > MAX_AUDIO_SIZE) {
    return Response.json(
      { error: "Ukuran file audio maksimal adalah 10 MB." },
      { status: 400 },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const detected = detectSafeAudioFormat(buffer);
  if (!detected) {
    return Response.json(
      {
        error:
          "Format audio harus berupa file asli MP3, WAV, OGG, atau M4A.",
      },
      { status: 400 },
    );
  }

  const filename = `${slot}-${Date.now()}-${randomBytes(4).toString("hex")}.${detected.ext}`;
  const audioUrl = await uploadPublicImage({
    folder: "audio",
    filename,
    buffer,
    contentType: detected.mime,
  });

  const fieldName = SLOT_FIELD_MAP[slot];
  let previousUrl: string | null = null;

  await db.transaction(async (tx) => {
    const [config] = await tx
      .select()
      .from(eventConfigs)
      .where(eq(eventConfigs.eventId, eventId))
      .for("update")
      .limit(1);

    if (!config) {
      throw new Error("CONFIG_NOT_FOUND");
    }

    const before = (config.animationConfig ?? {}) as Record<string, unknown>;
    previousUrl =
      typeof before[fieldName] === "string" ? (before[fieldName] as string) : null;

    const nextConfig = {
      ...before,
      [fieldName]: audioUrl,
    };

    await tx
      .update(eventConfigs)
      .set({
        animationConfig: nextConfig,
        configVersion: sql`${eventConfigs.configVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(eventConfigs.id, config.id));

    await tx.insert(auditLogs).values({
      eventId,
      actorId: actor.id,
      action: "EVENT_STAGE_AUDIO_UPDATED",
      entityType: "event_config",
      entityId: config.id,
      beforeJson: { [fieldName]: previousUrl },
      afterJson: { [fieldName]: audioUrl },
    });
  });

  if (previousUrl && previousUrl !== audioUrl) {
    await deletePublicImage(previousUrl);
  }

  revalidatePath(`/events/${eventId}/settings`);
  revalidatePath(`/presentation/${eventId}`);
  return Response.json({ success: true, slot, audioUrl });
}

export async function DELETE(request: Request, { params }: RouteContext) {
  let actor: Awaited<ReturnType<typeof requireRole>>;
  try {
    actor = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  } catch {
    return Response.json(
      { error: "Tidak memiliki izin menghapus audio panggung." },
      { status: 403 },
    );
  }

  const { eventId } = await params;
  if (!uuidPattern.test(eventId)) {
    return Response.json({ error: "ID acara tidak valid." }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const slot = parseSlot(searchParams.get("slot"));
  if (!slot) {
    return Response.json(
      { error: "Slot audio tidak valid." },
      { status: 400 },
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
  if (event.status === "COMPLETED" || event.status === "ARCHIVED") {
    return Response.json(
      { error: "Audio panggung tidak dapat diubah setelah acara selesai." },
      { status: 409 },
    );
  }

  const fieldName = SLOT_FIELD_MAP[slot];
  let previousUrl: string | null = null;

  await db.transaction(async (tx) => {
    const [config] = await tx
      .select()
      .from(eventConfigs)
      .where(eq(eventConfigs.eventId, eventId))
      .for("update")
      .limit(1);

    if (!config) return;

    const before = (config.animationConfig ?? {}) as Record<string, unknown>;
    previousUrl =
      typeof before[fieldName] === "string" ? (before[fieldName] as string) : null;

    const nextConfig = {
      ...before,
      [fieldName]: null,
    };

    await tx
      .update(eventConfigs)
      .set({
        animationConfig: nextConfig,
        configVersion: sql`${eventConfigs.configVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(eventConfigs.id, config.id));

    await tx.insert(auditLogs).values({
      eventId,
      actorId: actor.id,
      action: "EVENT_STAGE_AUDIO_REMOVED",
      entityType: "event_config",
      entityId: config.id,
      beforeJson: { [fieldName]: previousUrl },
      afterJson: { [fieldName]: null },
    });
  });

  if (previousUrl) {
    await deletePublicImage(previousUrl);
  }

  revalidatePath(`/events/${eventId}/settings`);
  revalidatePath(`/presentation/${eventId}`);
  return Response.json({ success: true, slot, audioUrl: null });
}

