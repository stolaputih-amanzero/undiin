import { z } from "zod";
import {
  authorizeDrawLifecycle,
  drawLifecycleErrorResponse,
} from "@/features/draws/api-auth";
import { rejectDraw } from "@/server/draw-engine";

type RouteContext = {
  params: Promise<{ drawId: string }>;
};

const bodySchema = z
  .object({
    reasonCode: z.string().regex(/^[A-Za-z0-9_]{1,64}$/),
    reasonNote: z.string().trim().min(1).max(1000),
  })
  .strict();

export async function POST(request: Request, { params }: RouteContext) {
  const authorization = await authorizeDrawLifecycle();
  if (authorization.response) {
    return authorization.response;
  }

  const { drawId } = await params;
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return Response.json(
      { error: "Data penolakan tidak valid." },
      { status: 400 },
    );
  }
  const parsed = bodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: "Kode dan catatan penolakan harus valid." },
      { status: 400 },
    );
  }

  try {
    const result = await rejectDraw({
      drawId,
      actorId: authorization.actorId,
      ...parsed.data,
    });
    return Response.json({ success: true, draw: result });
  } catch (error) {
    return drawLifecycleErrorResponse(error);
  }
}
