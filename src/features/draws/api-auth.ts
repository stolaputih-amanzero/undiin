import { auth } from "@/auth";
import type { UserRole } from "@/db/schema";
import { isUserRole } from "@/lib/auth/roles";
import { DrawEngineError } from "@/server/draw-engine";

const drawOperators: readonly UserRole[] = ["SUPER_ADMIN", "ADMIN", "OPERATOR"];

export async function authorizeDrawLifecycle() {
  const session = await auth();
  const user = session?.user;

  if (!user?.id || !isUserRole(user.role)) {
    return {
      actorId: null,
      response: Response.json(
        { error: "Silakan masuk terlebih dahulu." },
        { status: 401 },
      ),
    };
  }
  if (!drawOperators.includes(user.role)) {
    return {
      actorId: null,
      response: Response.json(
        { error: "Anda tidak memiliki akses." },
        { status: 403 },
      ),
    };
  }

  return { actorId: user.id, response: null };
}

export function drawLifecycleErrorResponse(error: unknown): Response {
  if (!(error instanceof DrawEngineError)) {
    throw error;
  }

  const status =
    error.code === "DRAW_NOT_FOUND" || error.code === "SESSION_NOT_FOUND"
      ? 404
      : error.code === "INVALID_REQUEST" || error.code === "INVALID_REJECTION"
        ? 400
        : 409;
  return Response.json({ error: error.message, code: error.code }, { status });
}
