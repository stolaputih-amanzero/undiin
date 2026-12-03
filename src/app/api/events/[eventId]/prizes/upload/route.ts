import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { events } from "@/db/schema";
import { requireRole } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { detectSafeImageFormat } from "@/lib/image-validation";
import { uploadPublicImage } from "@/lib/storage";

type RouteContext = {
  params: Promise<{ eventId: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const MAX_FILE_SIZE = 4 * 1024 * 1024; // 4MB (aman untuk batas payload Vercel)

export async function POST(request: Request, { params }: RouteContext) {
  try {
    await requireRole(["ADMIN", "SUPER_ADMIN"]);
  } catch {
    return Response.json(
      { error: "Tidak memiliki izin mengunggah gambar." },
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

  if (event.status !== "DRAFT" && event.status !== "READY") {
    return Response.json(
      { error: "Gambar hadiah hanya dapat diunggah sebelum acara dikunci." },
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
      { error: "Pilih file gambar untuk diunggah." },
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
  const detected = detectSafeImageFormat(buffer, { allowGif: true });
  if (!detected) {
    return Response.json(
      { error: "Format gambar harus berupa file asli JPG, PNG, WebP, atau GIF." },
      { status: 400 },
    );
  }

  const filename = `prize-${Date.now()}-${randomBytes(4).toString("hex")}.${detected.ext}`;

  const fileUrl = await uploadPublicImage({
    folder: "prizes",
    filename,
    buffer,
    contentType: detected.mime,
  });

  return Response.json({ success: true, url: fileUrl });
}
