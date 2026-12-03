import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getEnv } from "./env";

type UploadImageParams = {
  folder: "winners" | "prizes" | "logos" | "audio";
  filename: string;
  buffer: Buffer;
  contentType: string;
};

/**
 * Uploads an image to Supabase Storage when configured, or falls back to
 * local `public/uploads` during local development.
 */
export async function uploadPublicImage({
  folder,
  filename,
  buffer,
  contentType,
}: UploadImageParams): Promise<string> {
  const env = getEnv();
  const supabaseUrl = env.SUPABASE_URL?.replace(/\/+$/, "");
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = env.SUPABASE_STORAGE_BUCKET;

  if (supabaseUrl && serviceRoleKey) {
    const objectPath = `${folder}/${filename}`;
    const uploadEndpoint = `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath}`;

    const response = await fetch(uploadEndpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serviceRoleKey}`,
        apikey: serviceRoleKey,
        "Content-Type": contentType,
        "x-upsert": "true",
      },
      body: new Uint8Array(buffer),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(
        `Gagal mengunggah ke Supabase Storage (${response.status}): ${detail || response.statusText}`,
      );
    }

    return `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/${objectPath}`;
  }

  if (process.env.VERCEL === "1") {
    throw new Error(
      "SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib dikonfigurasi untuk upload file di Vercel.",
    );
  }

  const uploadsDir = join(process.cwd(), "public", "uploads", folder);
  await mkdir(uploadsDir, { recursive: true });
  await writeFile(join(uploadsDir, filename), buffer);

  return `/uploads/${folder}/${filename}`;
}

/**
 * Best-effort removal of a previously uploaded image from Supabase Storage or local disk.
 */
export async function deletePublicImage(
  fileUrl: string | null | undefined,
): Promise<void> {
  if (!fileUrl) return;

  const env = getEnv();
  const supabaseUrl = env.SUPABASE_URL?.replace(/\/+$/, "");
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = env.SUPABASE_STORAGE_BUCKET;

  if (supabaseUrl && serviceRoleKey) {
    const publicPrefix = `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/`;
    if (fileUrl.startsWith(publicPrefix)) {
      const objectPath = fileUrl.slice(publicPrefix.length);
      const deleteEndpoint = `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath}`;
      await fetch(deleteEndpoint, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${serviceRoleKey}`,
          apikey: serviceRoleKey,
        },
      }).catch(() => {});
    }
    return;
  }

  if (fileUrl.startsWith("/uploads/")) {
    const relativePath = fileUrl.replace(/^\/+/, "");
    const localPath = join(process.cwd(), "public", relativePath);
    await unlink(localPath).catch(() => {});
  }
}

