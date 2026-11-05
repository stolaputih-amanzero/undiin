import {
  authorizeDrawLifecycle,
  drawLifecycleErrorResponse,
} from "@/features/draws/api-auth";
import { finalizeDraw } from "@/server/draw-engine";

type RouteContext = {
  params: Promise<{ drawId: string }>;
};

export async function POST(_request: Request, { params }: RouteContext) {
  const authorization = await authorizeDrawLifecycle();
  if (authorization.response) {
    return authorization.response;
  }

  const { drawId } = await params;
  try {
    const result = await finalizeDraw({
      drawId,
      actorId: authorization.actorId,
    });
    return Response.json({ success: true, draw: result });
  } catch (error) {
    return drawLifecycleErrorResponse(error);
  }
}
