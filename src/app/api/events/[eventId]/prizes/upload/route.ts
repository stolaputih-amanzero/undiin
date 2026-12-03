import { requireRole } from "@/lib/auth/require-role";
import { uploadPublicImage } from "@/lib/storage";

type RouteContext = {
  params: Promise<{ eventId: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const allowedMimeTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/svg+xml",
]);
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
      { error: "Pilih file gambar untuk diunggah." },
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
      { error: "Format gambar harus JPG, PNG, WebP, GIF, atau SVG." },
      { status: 400 },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const extension =
    file.name.split(".").pop()?.toLowerCase() ||
    file.type.split("/")[1] ||
    "webp";
  const sanitizedExt = extension.replace(/[^a-z0-9]/g, "");
  const filename = `prize-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${sanitizedExt}`;

  const fileUrl = await uploadPublicImage({
    folder: "prizes",
    filename,
    buffer,
    contentType: file.type,
  });

  return Response.json({ success: true, url: fileUrl });
}
