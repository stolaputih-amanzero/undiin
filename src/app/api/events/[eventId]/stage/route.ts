import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auditLogs, events } from "@/db/schema";
import { authorizeDrawLifecycle } from "@/features/draws/api-auth";
import { db } from "@/lib/db";

type RouteContext = {
  params: Promise<{ eventId: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const stageCommandSchema = z.object({
  scene: z.enum(["AUTO", "WELCOME", "SPOTLIGHT"]),
  spotlightPrizeId: z.string().uuid().nullable().optional(),
  showWinnersOverlay: z.boolean().optional(),
});

export async function POST(request: Request, { params }: RouteContext) {
  const authorization = await authorizeDrawLifecycle();
  if (authorization.response || !authorization.actorId) {
    return authorization.response!;
  }

  const { eventId } = await params;
  if (!uuidPattern.test(eventId)) {
    return Response.json({ error: "ID acara tidak valid." }, { status: 400 });
  }

  const payload = await request.json().catch(() => null);
  const parsed = stageCommandSchema.safeParse(payload);
  if (!parsed.success) {
    return Response.json(
      { error: "Perintah panggung tidak valid." },
      { status: 400 },
    );
  }

  const [event] = await db
    .select({ id: events.id, status: events.status, stageState: events.stageState })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);

  if (!event) {
    return Response.json({ error: "Acara tidak ditemukan." }, { status: 404 });
  }

  if (event.status !== "LOCKED" && event.status !== "RUNNING") {
    return Response.json(
      { error: "Kontrol panggung hanya tersedia untuk acara yang terkunci atau berlangsung." },
      { status: 409 },
    );
  }

  const nextState = {
    scene: parsed.data.scene,
    spotlightPrizeId: parsed.data.spotlightPrizeId ?? null,
    showWinnersOverlay: parsed.data.showWinnersOverlay ?? false,
    updatedAt: new Date().toISOString(),
  };

  await db.transaction(async (tx) => {
    await tx
      .update(events)
      .set({ stageState: nextState, updatedAt: new Date() })
      .where(and(eq(events.id, eventId)));

    await tx.insert(auditLogs).values({
      eventId,
      actorId: authorization.actorId,
      action: "STAGE_SCENE_UPDATED",
      entityType: "event",
      entityId: eventId,
      beforeJson: event.stageState,
      afterJson: nextState,
    });
  });

  revalidatePath(`/presentation/${eventId}`);
  return Response.json({ success: true, stageState: nextState });
}

