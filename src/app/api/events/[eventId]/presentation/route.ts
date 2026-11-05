import { z } from "zod";
import { getEventForPresentation } from "@/features/draws/operator-data";

type RouteContext = {
  params: Promise<{ eventId: string }>;
};

const uuidSchema = z.string().uuid();

export async function GET(_request: Request, { params }: RouteContext) {
  const { eventId } = await params;
  if (!uuidSchema.safeParse(eventId).success) {
    return Response.json({ error: "ID acara tidak valid." }, { status: 400 });
  }

  const snapshot = await getEventForPresentation(eventId);
  if (!snapshot) {
    return Response.json({ error: "Acara tidak ditemukan." }, { status: 404 });
  }

  return Response.json(snapshot, {
    headers: { "Cache-Control": "no-store" },
  });
}
