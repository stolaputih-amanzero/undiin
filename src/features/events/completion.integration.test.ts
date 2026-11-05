import { randomUUID } from "node:crypto";
import { config as loadDotEnv } from "dotenv";
import { describe, expect, it } from "vitest";

const integrationEnabled = process.env.DRAW_ENGINE_INTEGRATION_TESTS === "1";
if (integrationEnabled && !process.env.DATABASE_URL) {
  loadDotEnv({ path: ".env.local", quiet: true });
  loadDotEnv({ quiet: true });
}

describe.skipIf(!integrationEnabled)("event completion database guard", () => {
  it("counts finalized slots and blocks unresolved draws", async () => {
    const [drizzle, schema, database, completion] = await Promise.all([
      import("drizzle-orm"),
      import("../../db/schema"),
      import("../../lib/db"),
      import("./completion"),
    ]);
    const { and, eq } = drizzle;
    const { db } = database;
    const eventId = randomUUID();
    const prizeId = randomUUID();
    const sessionId = randomUUID();
    const slotIds = [randomUUID(), randomUUID()];

    class RollbackFixture extends Error {}

    try {
      await db.transaction(async (tx) => {
        await tx.insert(schema.events).values({
          id: eventId,
          title: "Completion integration",
          slug: `completion-${eventId}`,
          status: "RUNNING",
        });
        await tx.insert(schema.prizes).values({
          id: prizeId,
          eventId,
          name: "Hadiah uji",
          quantity: slotIds.length,
          drawOrder: 1,
          status: "ACTIVE",
        });
        await tx.insert(schema.prizeSlots).values(
          slotIds.map((id, index) => ({
            id,
            prizeId,
            slotNumber: index + 1,
          })),
        );
        await tx.insert(schema.drawSessions).values({
          id: sessionId,
          eventId,
          status: "OPEN",
          configSnapshot: {},
        });
        await tx.insert(schema.draws).values([
          {
            sessionId,
            prizeId,
            prizeSlotId: slotIds[0],
            sequenceNo: 1,
            status: "FINALIZED",
            strategy: "RANDOM",
            policySnapshot: {},
            poolSize: 1,
            idempotencyKey: randomUUID(),
          },
          {
            sessionId,
            prizeId,
            prizeSlotId: slotIds[1],
            sequenceNo: 2,
            status: "SELECTED",
            strategy: "RANDOM",
            policySnapshot: {},
            poolSize: 1,
            idempotencyKey: randomUUID(),
          },
          {
            sessionId,
            prizeId,
            prizeSlotId: slotIds[0],
            sequenceNo: 3,
            status: "FINALIZED",
            strategy: "RANDOM",
            policySnapshot: {},
            poolSize: 1,
            idempotencyKey: randomUUID(),
          },
        ]);

        const partial = await completion.getEventCompletionCounts(tx, eventId);
        expect(partial).toEqual({
          activeSlotCount: 2,
          finalizedSlotCount: 1,
          unresolvedDrawCount: 1,
          openSessionCount: 1,
        });
        expect(
          completion.evaluateCompletionPreflight({
            eventStatus: "RUNNING",
            ...partial,
          }).isReady,
        ).toBe(false);

        await tx
          .update(schema.draws)
          .set({ status: "FINALIZED" })
          .where(
            and(
              eq(schema.draws.sessionId, sessionId),
              eq(schema.draws.sequenceNo, 2),
            ),
          );
        const complete = await completion.getEventCompletionCounts(tx, eventId);
        expect(
          completion.evaluateCompletionPreflight({
            eventStatus: "RUNNING",
            ...complete,
          }).isReady,
        ).toBe(true);

        throw new RollbackFixture();
      });
    } catch (error) {
      if (!(error instanceof RollbackFixture)) throw error;
    }
  });

  it("rejects new draw starts after an event is completed", async () => {
    const [drizzle, schema, database, operator] = await Promise.all([
      import("drizzle-orm"),
      import("../../db/schema"),
      import("../../lib/db"),
      import("../draws/operator-data"),
    ]);
    const { eq } = drizzle;
    const eventId = randomUUID();
    const { db } = database;

    await db.insert(schema.events).values({
      id: eventId,
      title: "Completed event guard",
      slug: `completed-${eventId}`,
      status: "COMPLETED",
    });

    try {
      await expect(
        operator.startOperatorDraw({
          eventId,
          actorId: randomUUID(),
          idempotencyKey: randomUUID(),
        }),
      ).resolves.toBe("NO_MORE_SLOTS");
    } finally {
      await db.delete(schema.events).where(eq(schema.events.id, eventId));
    }
  });
});
