import { z } from "zod";
import {
  authorizeDrawLifecycle,
  drawLifecycleErrorResponse,
} from "@/features/draws/api-auth";
import {
  getOperatorSnapshot,
  startOperatorDraw,
} from "@/features/draws/operator-data";

type RouteContext = {
  params: Promise<{ eventId: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const bodySchema = z.object({
  idempotencyKey: z.string().uuid(),
  prizeId: z.string().uuid().optional(),
});

export async function GET(request: Request, { params }: RouteContext) {
  const authorization = await authorizeDrawLifecycle();
  if (authorization.response) {
    return authorization.response;
  }

  const { eventId } = await params;
  if (!uuidPattern.test(eventId)) {
    return Response.json({ error: "ID acara tidak valid." }, { status: 400 });
  }

  const url = new URL(request.url);
  const prizeIdParam = url.searchParams.get("prizeId");
  const preferredPrizeId =
    prizeIdParam && uuidPattern.test(prizeIdParam) ? prizeIdParam : undefined;

  try {
    const snapshot = await getOperatorSnapshot(eventId, preferredPrizeId);
    if (!snapshot) {
      return Response.json(
        { error: "Acara tidak ditemukan atau belum dikunci." },
        { status: 404 },
      );
    }
    return Response.json(snapshot, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return drawLifecycleErrorResponse(error);
  }
}

export async function POST(request: Request, { params }: RouteContext) {
  const authorization = await authorizeDrawLifecycle();
  if (authorization.response) {
    return authorization.response;
  }

  const { eventId } = await params;
  if (!uuidPattern.test(eventId)) {
    return Response.json({ error: "ID acara tidak valid." }, { status: 400 });
  }
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return Response.json(
      { error: "Permintaan pengundian tidak valid." },
      { status: 400 },
    );
  }
  const parsed = bodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: "Kunci idempotensi atau ID hadiah tidak valid." },
      { status: 400 },
    );
  }

  try {
    const outcome = await startOperatorDraw({
      eventId,
      actorId: authorization.actorId,
      idempotencyKey: parsed.data.idempotencyKey,
      prizeId: parsed.data.prizeId,
    });
    const snapshot = await getOperatorSnapshot(eventId, parsed.data.prizeId);
    if (!snapshot) {
      return Response.json(
        { error: "Acara tidak ditemukan atau tidak siap untuk undian." },
        { status: 409 },
      );
    }
    return Response.json(
      { ...snapshot, drawOutcome: outcome },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return drawLifecycleErrorResponse(error);
  }
}
