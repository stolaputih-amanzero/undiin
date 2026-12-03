import { createHash } from "node:crypto";
import { z } from "zod";
import { getEventForPresentation } from "@/features/draws/operator-data";
import { verifyPresentationAccess } from "@/lib/auth/presentation-token";

type RouteContext = {
  params: Promise<{ eventId: string }>;
};

const uuidSchema = z.string().uuid();

export async function GET(request: Request, { params }: RouteContext) {
  const { eventId } = await params;
  if (!uuidSchema.safeParse(eventId).success) {
    return Response.json({ error: "ID acara tidak valid." }, { status: 400 });
  }

  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  const access = await verifyPresentationAccess(eventId, token);

  if (!access.exists) {
    return Response.json({ error: "Acara tidak ditemukan." }, { status: 404 });
  }
  if (!access.authorized) {
    return Response.json(
      { error: "Tautan proyektor tidak sah atau kedaluwarsa." },
      { status: 403 },
    );
  }

  const snapshot = await getEventForPresentation(eventId);
  if (!snapshot) {
    return Response.json({ error: "Acara tidak ditemukan." }, { status: 404 });
  }

  const serialized = JSON.stringify(snapshot);
  const etag = `W/"${createHash("sha1").update(serialized).digest("hex")}"`;

  if (request.headers.get("if-none-match") === etag) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: etag,
        "Cache-Control": "no-store",
      },
    });
  }

  return new Response(serialized, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ETag: etag,
    },
  });
}
