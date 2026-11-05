import { randomUUID } from "node:crypto";
import { config as loadDotEnv } from "dotenv";
import { describe, expect, it } from "vitest";
import { HYBRID_BLOCK_STRATEGY } from "../features/events/draw-strategy";

const integrationEnabled = process.env.DRAW_ENGINE_INTEGRATION_TESTS === "1";
if (integrationEnabled && !process.env.DATABASE_URL) {
  loadDotEnv({ path: ".env.local", quiet: true });
  loadDotEnv({ quiet: true });
}

describe.skipIf(!integrationEnabled)("random draw database integration", () => {
  async function loadDatabaseModules() {
    const [drizzle, schema, database, engine, operator] = await Promise.all([
      import("drizzle-orm"),
      import("../db/schema"),
      import("../lib/db"),
      import("./draw-engine"),
      import("../features/draws/operator-data"),
    ]);
    return { drizzle, schema, db: database.db, engine, operator };
  }

  it("persists one selected result atomically, replays its key, and rolls back fixtures", async () => {
    const { drizzle, schema, db, engine } = await loadDatabaseModules();
    const { and, count, eq } = drizzle;

    const fixtureId = randomUUID();
    const actorId = randomUUID();
    const sessionId = randomUUID();
    const prizeId = randomUUID();
    const slotIds = [randomUUID(), randomUUID()];
    const couponIds = [randomUUID(), randomUUID()];
    const idempotencyKey = randomUUID();

    class RollbackFixture extends Error {}

    let completed = false;
    try {
      await db.transaction(async (tx) => {
        await tx.insert(schema.events).values({
          id: fixtureId,
          title: "Draw engine integration",
          slug: `draw-engine-${fixtureId}`,
          status: "LOCKED",
        });
        await tx.insert(schema.eventConfigs).values({
          eventId: fixtureId,
          couponFormat: {
            preserveLeadingZeros: true,
            duplicatePolicy: "REJECT",
          },
          allowRepeatWinner: false,
          drawStrategy: "RANDOM",
          blockStrategy: null,
          animationConfig: { revealMode: "LEFT_TO_RIGHT" },
        });
        await tx.insert(schema.coupons).values([
          {
            id: couponIds[0],
            eventId: fixtureId,
            couponNumber: "0001",
            normalizedNumber: "0001",
            status: "ACTIVE",
          },
          {
            id: couponIds[1],
            eventId: fixtureId,
            couponNumber: "0002",
            normalizedNumber: "0002",
            status: "ACTIVE",
          },
        ]);
        await tx.insert(schema.prizes).values({
          id: prizeId,
          eventId: fixtureId,
          name: "Hadiah uji",
          category: "UTAMA",
          tier: 1,
          quantity: 2,
          drawOrder: 1,
          status: "ACTIVE",
          eligibilityRule: { couponNumbers: ["0001", "0002"] },
        });
        await tx.insert(schema.prizeSlots).values([
          { id: slotIds[0], prizeId, slotNumber: 1 },
          { id: slotIds[1], prizeId, slotNumber: 2 },
        ]);
        await tx.insert(schema.drawSessions).values({
          id: sessionId,
          eventId: fixtureId,
          status: "OPEN",
          configSnapshot: {
            drawStrategy: "RANDOM",
            allowRepeatWinner: false,
          },
        });

        const request = {
          sessionId,
          prizeSlotId: slotIds[0],
          idempotencyKey,
          actorId,
        };
        const result = await engine.executeRandomDrawInTransaction(tx, request);
        expect(result).toMatchObject({
          sessionId,
          prizeId,
          prizeSlotId: slotIds[0],
          status: "SELECTED",
          strategy: "RANDOM",
          poolSize: 2,
          replayed: false,
        });
        expect(couponIds).toContain(result.couponId);
        expect(["0001", "0002"]).toContain(result.couponNumber);

        const replay = await engine.executeRandomDrawInTransaction(tx, request);
        expect(replay).toMatchObject({
          drawId: result.drawId,
          couponId: result.couponId,
          replayed: true,
        });

        await tx
          .update(schema.coupons)
          .set({ status: "INACTIVE" })
          .where(eq(schema.coupons.eventId, fixtureId));
        await expect(
          engine.executeRandomDrawInTransaction(tx, {
            ...request,
            prizeSlotId: slotIds[1],
            idempotencyKey: randomUUID(),
          }),
        ).rejects.toMatchObject({ code: "NO_ELIGIBLE_COUPONS" });

        const [drawCount] = await tx
          .select({ total: count() })
          .from(schema.draws)
          .where(eq(schema.draws.sessionId, sessionId));
        expect(drawCount?.total).toBe(1);

        const [auditCount] = await tx
          .select({ total: count() })
          .from(schema.auditLogs)
          .where(
            and(
              eq(schema.auditLogs.eventId, fixtureId),
              eq(schema.auditLogs.action, "DRAW_SELECTED"),
            ),
          );
        expect(auditCount?.total).toBe(1);

        throw new RollbackFixture();
      });
    } catch (error) {
      if (!(error instanceof RollbackFixture)) {
        throw error;
      }
      completed = true;
    }

    expect(completed).toBe(true);
    const [remainingEvent] = await db
      .select({ id: schema.events.id })
      .from(schema.events)
      .where(eq(schema.events.id, fixtureId))
      .limit(1);
    expect(remainingEvent).toBeUndefined();
  });

  it("selects and replays a HYBRID draw from the least-winner Hiburan block", async () => {
    const { drizzle, schema, db, engine } = await loadDatabaseModules();
    const { and, eq } = drizzle;
    const eventId = randomUUID();
    const actorId = randomUUID();
    const sessionId = randomUUID();
    const currentPrizeId = randomUUID();
    const previousPrizeId = randomUUID();
    const currentSlotId = randomUUID();
    const previousSlotId = randomUUID();
    const couponAId = randomUUID();
    const couponBId = randomUUID();
    const previousDrawId = randomUUID();
    const idempotencyKey = randomUUID();

    class RollbackFixture extends Error {}

    let completed = false;
    try {
      await db.transaction(async (tx) => {
        await tx.insert(schema.events).values({
          id: eventId,
          title: "Hybrid draw integration",
          slug: `hybrid-draw-${eventId}`,
          status: "LOCKED",
        });
        await tx.insert(schema.eventConfigs).values({
          eventId,
          couponFormat: {
            preserveLeadingZeros: true,
            duplicatePolicy: "REJECT",
          },
          allowRepeatWinner: true,
          drawStrategy: "HYBRID",
          blockStrategy: HYBRID_BLOCK_STRATEGY,
          animationConfig: { revealMode: "LEFT_TO_RIGHT" },
        });
        await tx.insert(schema.coupons).values([
          {
            id: couponAId,
            eventId,
            couponNumber: "0001",
            normalizedNumber: "0001",
            blockKey: "A",
            status: "ACTIVE",
          },
          {
            id: couponBId,
            eventId,
            couponNumber: "0002",
            normalizedNumber: "0002",
            blockKey: "B",
            status: "ACTIVE",
          },
        ]);
        await tx.insert(schema.prizes).values([
          {
            id: currentPrizeId,
            eventId,
            name: "Hiburan berikutnya",
            category: "HIBURAN",
            tier: 1,
            quantity: 1,
            drawOrder: 1,
            status: "ACTIVE",
          },
          {
            id: previousPrizeId,
            eventId,
            name: "Hiburan sebelumnya",
            category: "HIBURAN",
            tier: 1,
            quantity: 1,
            drawOrder: 2,
            status: "ACTIVE",
          },
        ]);
        await tx.insert(schema.prizeSlots).values([
          { id: currentSlotId, prizeId: currentPrizeId, slotNumber: 1 },
          { id: previousSlotId, prizeId: previousPrizeId, slotNumber: 1 },
        ]);
        await tx.insert(schema.drawSessions).values({
          id: sessionId,
          eventId,
          status: "OPEN",
          configSnapshot: {
            drawStrategy: "HYBRID",
            allowRepeatWinner: true,
          },
        });
        await tx.insert(schema.draws).values({
          id: previousDrawId,
          sessionId,
          prizeId: previousPrizeId,
          prizeSlotId: previousSlotId,
          couponId: couponAId,
          sequenceNo: 1,
          status: "FINALIZED",
          strategy: "HYBRID",
          policySnapshot: { selectedBlock: "A" },
          poolSize: 2,
          idempotencyKey: randomUUID(),
        });
        await tx.insert(schema.winners).values({
          eventId,
          drawId: previousDrawId,
          couponId: couponAId,
          prizeId: previousPrizeId,
          status: "CONFIRMED",
        });

        const request = {
          sessionId,
          prizeSlotId: currentSlotId,
          idempotencyKey,
          actorId,
        };
        const result = await engine.executeDrawInTransaction(tx, request);
        expect(result).toMatchObject({
          prizeId: currentPrizeId,
          prizeSlotId: currentSlotId,
          strategy: "HYBRID",
          selectedBlock: "B",
          couponId: couponBId,
          couponNumber: "0002",
          poolSize: 2,
          replayed: false,
        });

        const replay = await engine.executeDrawInTransaction(tx, request);
        expect(replay).toMatchObject({
          drawId: result.drawId,
          strategy: "HYBRID",
          selectedBlock: "B",
          couponId: couponBId,
          replayed: true,
        });

        const [persistedDraw] = await tx
          .select({
            strategy: schema.draws.strategy,
            policySnapshot: schema.draws.policySnapshot,
          })
          .from(schema.draws)
          .where(eq(schema.draws.id, result.drawId))
          .limit(1);
        expect(persistedDraw).toMatchObject({
          strategy: "HYBRID",
          policySnapshot: {
            selectedBlock: "B",
            selectedBlockPoolSize: 1,
            blockWinnerCounts: { A: 1 },
          },
        });

        const [audit] = await tx
          .select({ afterJson: schema.auditLogs.afterJson })
          .from(schema.auditLogs)
          .where(
            and(
              eq(schema.auditLogs.eventId, eventId),
              eq(schema.auditLogs.action, "DRAW_SELECTED"),
            ),
          )
          .limit(1);
        expect(audit?.afterJson).toMatchObject({
          strategy: "HYBRID",
          selectedBlock: "B",
          policySnapshot: {
            selectedBlock: "B",
            selectedBlockPoolSize: 1,
            blockWinnerCounts: { A: 1 },
          },
        });

        throw new RollbackFixture();
      });
    } catch (error) {
      if (!(error instanceof RollbackFixture)) {
        throw error;
      }
      completed = true;
    }

    expect(completed).toBe(true);
    const [remainingEvent] = await db
      .select({ id: schema.events.id })
      .from(schema.events)
      .where(eq(schema.events.id, eventId))
      .limit(1);
    expect(remainingEvent).toBeUndefined();
  });

  it("enforces lifecycle transitions, finalizes winners, and redraws after rejection", async () => {
    const { drizzle, schema, db, engine } = await loadDatabaseModules();
    const { count, eq } = drizzle;
    const eventId = randomUUID();
    const actorId = randomUUID();
    const sessionId = randomUUID();
    const prizeId = randomUUID();
    const slotIds = [randomUUID(), randomUUID(), randomUUID()];
    const couponIds = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const drawIds = [randomUUID(), randomUUID(), randomUUID()];

    class RollbackFixture extends Error {}

    let completed = false;
    try {
      await db.transaction(async (tx) => {
        await tx.insert(schema.events).values({
          id: eventId,
          title: "Draw lifecycle integration",
          slug: `draw-lifecycle-${eventId}`,
          status: "LOCKED",
        });
        await tx.insert(schema.eventConfigs).values({
          eventId,
          couponFormat: {
            preserveLeadingZeros: true,
            duplicatePolicy: "REJECT",
          },
          allowRepeatWinner: false,
          drawStrategy: "RANDOM",
          blockStrategy: null,
          animationConfig: { revealMode: "LEFT_TO_RIGHT" },
        });
        await tx.insert(schema.coupons).values([
          {
            id: couponIds[0],
            eventId,
            couponNumber: "0001",
            normalizedNumber: "0001",
            status: "ACTIVE",
          },
          {
            id: couponIds[1],
            eventId,
            couponNumber: "0002",
            normalizedNumber: "0002",
            status: "ACTIVE",
          },
          {
            id: couponIds[2],
            eventId,
            couponNumber: "0003",
            normalizedNumber: "0003",
            status: "ACTIVE",
          },
          {
            id: couponIds[3],
            eventId,
            couponNumber: "0004",
            normalizedNumber: "0004",
            status: "ACTIVE",
          },
        ]);
        await tx.insert(schema.prizes).values({
          id: prizeId,
          eventId,
          name: "Hadiah lifecycle",
          category: "UTAMA",
          tier: 1,
          quantity: 3,
          drawOrder: 1,
          status: "ACTIVE",
        });
        await tx.insert(schema.prizeSlots).values([
          { id: slotIds[0], prizeId, slotNumber: 1 },
          { id: slotIds[1], prizeId, slotNumber: 2 },
          { id: slotIds[2], prizeId, slotNumber: 3 },
        ]);
        await tx.insert(schema.drawSessions).values({
          id: sessionId,
          eventId,
          status: "OPEN",
          configSnapshot: { drawStrategy: "RANDOM" },
        });
        await tx.insert(schema.draws).values([
          {
            id: drawIds[0],
            sessionId,
            prizeId,
            prizeSlotId: slotIds[0],
            couponId: couponIds[0],
            sequenceNo: 1,
            status: "SELECTED",
            strategy: "RANDOM",
            policySnapshot: {},
            poolSize: 4,
            idempotencyKey: randomUUID(),
          },
          {
            id: drawIds[1],
            sessionId,
            prizeId,
            prizeSlotId: slotIds[1],
            couponId: couponIds[1],
            sequenceNo: 2,
            status: "SELECTED",
            strategy: "RANDOM",
            policySnapshot: {},
            poolSize: 4,
            idempotencyKey: randomUUID(),
          },
          {
            id: drawIds[2],
            sessionId,
            prizeId,
            prizeSlotId: slotIds[2],
            couponId: couponIds[3],
            sequenceNo: 3,
            status: "SELECTED",
            strategy: "RANDOM",
            policySnapshot: {},
            poolSize: 4,
            idempotencyKey: randomUUID(),
          },
        ]);

        const confirmed = await engine.confirmDrawInTransaction(tx, {
          drawId: drawIds[0],
          actorId,
        });
        expect(confirmed.status).toBe("CONFIRMED");
        const [beforeFinalize] = await tx
          .select({ total: count() })
          .from(schema.winners)
          .where(eq(schema.winners.drawId, drawIds[0]));
        expect(beforeFinalize?.total).toBe(0);
        await expect(
          engine.rejectDrawInTransaction(tx, {
            drawId: drawIds[0],
            actorId,
            reasonCode: "OPERATOR_REJECTED",
            reasonNote: "Tidak sesuai",
          }),
        ).rejects.toMatchObject({ code: "DRAW_STATE_CONFLICT" });

        const finalized = await engine.finalizeDrawInTransaction(tx, {
          drawId: drawIds[0],
          actorId,
        });
        expect(finalized).toMatchObject({
          drawId: drawIds[0],
          status: "FINALIZED",
        });
        const [winnerCount] = await tx
          .select({ total: count() })
          .from(schema.winners)
          .where(eq(schema.winners.drawId, drawIds[0]));
        expect(winnerCount?.total).toBe(1);
        await expect(
          engine.finalizeDrawInTransaction(tx, {
            drawId: drawIds[0],
            actorId,
          }),
        ).rejects.toMatchObject({ code: "DRAW_STATE_CONFLICT" });

        const rejected = await engine.rejectDrawInTransaction(tx, {
          drawId: drawIds[1],
          actorId,
          reasonCode: "IDENTITY_MISMATCH",
          reasonNote: "Data peserta tidak cocok",
        });
        expect(rejected.status).toBe("REJECTED");
        const [rejectedDraw] = await tx
          .select({
            status: schema.draws.status,
            rejectionCode: schema.draws.rejectionCode,
            rejectionReason: schema.draws.rejectionReason,
          })
          .from(schema.draws)
          .where(eq(schema.draws.id, drawIds[1]));
        expect(rejectedDraw).toEqual({
          status: "REJECTED",
          rejectionCode: "IDENTITY_MISMATCH",
          rejectionReason: "Data peserta tidak cocok",
        });

        await tx
          .update(schema.coupons)
          .set({ status: "INACTIVE" })
          .where(eq(schema.coupons.id, couponIds[3]));
        const redraw = await engine.executeDrawInTransaction(tx, {
          sessionId,
          prizeSlotId: slotIds[1],
          idempotencyKey: randomUUID(),
          actorId,
        });
        expect(redraw).toMatchObject({
          prizeSlotId: slotIds[1],
          couponId: couponIds[2],
          couponNumber: "0003",
        });

        const lifecycleActions = await tx
          .select({ action: schema.auditLogs.action })
          .from(schema.auditLogs)
          .where(eq(schema.auditLogs.eventId, eventId));
        expect(lifecycleActions.map(({ action }) => action)).toEqual(
          expect.arrayContaining([
            "DRAW_CONFIRMED",
            "DRAW_REJECTED",
            "WINNER_FINALIZED",
            "DRAW_SELECTED",
          ]),
        );

        throw new RollbackFixture();
      });
    } catch (error) {
      if (!(error instanceof RollbackFixture)) {
        throw error;
      }
      completed = true;
    }

    expect(completed).toBe(true);
    const [remainingEvent] = await db
      .select({ id: schema.events.id })
      .from(schema.events)
      .where(eq(schema.events.id, eventId))
      .limit(1);
    expect(remainingEvent).toBeUndefined();
  });

  it("allows only one concurrent confirm or reject transition", async () => {
    const { drizzle, schema, db, engine } = await loadDatabaseModules();
    const { eq, inArray } = drizzle;
    const eventId = randomUUID();
    const sessionId = randomUUID();
    const prizeId = randomUUID();
    const slotId = randomUUID();
    const couponId = randomUUID();
    const drawId = randomUUID();
    const actorId = randomUUID();

    try {
      await db.transaction(async (tx) => {
        await tx.insert(schema.events).values({
          id: eventId,
          title: "Draw lifecycle concurrency",
          slug: `draw-lifecycle-concurrency-${eventId}`,
          status: "LOCKED",
        });
        await tx.insert(schema.drawSessions).values({
          id: sessionId,
          eventId,
          status: "OPEN",
          configSnapshot: { drawStrategy: "RANDOM" },
        });
        await tx.insert(schema.prizes).values({
          id: prizeId,
          eventId,
          name: "Hadiah lifecycle concurrency",
          category: "UTAMA",
          tier: 1,
          quantity: 1,
          drawOrder: 1,
          status: "ACTIVE",
        });
        await tx.insert(schema.prizeSlots).values({
          id: slotId,
          prizeId,
          slotNumber: 1,
        });
        await tx.insert(schema.coupons).values({
          id: couponId,
          eventId,
          couponNumber: "0099",
          normalizedNumber: "0099",
          status: "ACTIVE",
        });
        await tx.insert(schema.draws).values({
          id: drawId,
          sessionId,
          prizeId,
          prizeSlotId: slotId,
          couponId,
          sequenceNo: 1,
          status: "SELECTED",
          strategy: "RANDOM",
          policySnapshot: {},
          poolSize: 1,
          idempotencyKey: randomUUID(),
        });
      });

      const outcomes = await Promise.allSettled([
        db.transaction((tx) =>
          engine.confirmDrawInTransaction(tx, { drawId, actorId }),
        ),
        db.transaction((tx) =>
          engine.rejectDrawInTransaction(tx, {
            drawId,
            actorId,
            reasonCode: "CONCURRENT_REJECT",
            reasonNote: "Hasil ditolak dalam pengujian",
          }),
        ),
      ]);
      expect(
        outcomes.filter((outcome) => outcome.status === "fulfilled"),
      ).toHaveLength(1);
      const failures = outcomes.filter(
        (outcome): outcome is PromiseRejectedResult =>
          outcome.status === "rejected",
      );
      expect(failures).toHaveLength(1);
      expect(failures[0]?.reason).toMatchObject({
        code: "DRAW_STATE_CONFLICT",
      });

      const [persistedDraw] = await db
        .select({ status: schema.draws.status })
        .from(schema.draws)
        .where(eq(schema.draws.id, drawId));
      expect(["CONFIRMED", "REJECTED"]).toContain(persistedDraw?.status);
    } finally {
      await db.transaction(async (tx) => {
        await tx
          .delete(schema.auditLogs)
          .where(eq(schema.auditLogs.eventId, eventId));
        await tx
          .delete(schema.draws)
          .where(
            inArray(
              schema.draws.sessionId,
              tx
                .select({ id: schema.drawSessions.id })
                .from(schema.drawSessions)
                .where(eq(schema.drawSessions.eventId, eventId)),
            ),
          );
        await tx.delete(schema.events).where(eq(schema.events.id, eventId));
      });
    }
  });

  it("recovers a selected draw on refresh and prevents duplicate start requests", async () => {
    const { drizzle, schema, db, engine, operator } =
      await loadDatabaseModules();
    const { count, eq, inArray } = drizzle;
    const eventId = randomUUID();
    const actorId = randomUUID();
    const prizeId = randomUUID();
    const slotId = randomUUID();
    const couponIds = [randomUUID(), randomUUID()];

    try {
      await db.transaction(async (tx) => {
        await tx.insert(schema.events).values({
          id: eventId,
          title: "Operator recovery integration",
          slug: `operator-recovery-${eventId}`,
          status: "LOCKED",
        });
        await tx.insert(schema.eventConfigs).values({
          eventId,
          couponFormat: {
            preserveLeadingZeros: true,
            duplicatePolicy: "REJECT",
          },
          allowRepeatWinner: false,
          drawStrategy: "RANDOM",
          blockStrategy: null,
          animationConfig: { revealMode: "LEFT_TO_RIGHT" },
        });
        await tx.insert(schema.coupons).values([
          {
            id: couponIds[0],
            eventId,
            couponNumber: "0101",
            normalizedNumber: "0101",
            status: "ACTIVE",
          },
          {
            id: couponIds[1],
            eventId,
            couponNumber: "0102",
            normalizedNumber: "0102",
            status: "ACTIVE",
          },
        ]);
        await tx.insert(schema.prizes).values({
          id: prizeId,
          eventId,
          name: "Hadiah operator",
          category: "UTAMA",
          tier: 1,
          quantity: 1,
          drawOrder: 1,
          status: "ACTIVE",
        });
        await tx.insert(schema.prizeSlots).values({
          id: slotId,
          prizeId,
          slotNumber: 1,
        });
      });

      const before = await operator.getOperatorSnapshot(eventId);
      expect(before).toMatchObject({
        event: { id: eventId, status: "LOCKED" },
        remainingSlots: 1,
        nextSlot: { id: slotId, eligibleCount: 2, strategy: "RANDOM" },
        draw: null,
      });

      const firstRequest = await operator.startOperatorDraw({
        eventId,
        actorId,
        idempotencyKey: randomUUID(),
      });
      expect(firstRequest).toBe("STARTED");
      const recovered = await operator.getOperatorSnapshot(eventId);
      expect(recovered).toMatchObject({
        event: { status: "RUNNING" },
        nextSlot: { id: slotId },
        draw: { status: "SELECTED", poolSize: 2 },
      });
      const selectedForPresentation =
        await operator.getEventForPresentation(eventId);
      expect(selectedForPresentation?.latestDraw).toMatchObject({
        id: recovered?.draw?.id,
        status: "SELECTED",
        couponNumber: recovered?.draw?.couponNumber,
      });
      expect(recovered?.draw?.couponNumber).toMatch(/^01\d{2}$/);

      const retryRequest = await operator.startOperatorDraw({
        eventId,
        actorId,
        idempotencyKey: randomUUID(),
      });
      expect(retryRequest).toBe("RESUMED");
      const [drawCount] = await db
        .select({ total: count() })
        .from(schema.draws)
        .innerJoin(
          schema.drawSessions,
          eq(schema.draws.sessionId, schema.drawSessions.id),
        )
        .where(eq(schema.drawSessions.eventId, eventId));
      expect(drawCount?.total).toBe(1);

      const selectedDrawId = recovered?.draw?.id;
      if (!selectedDrawId) {
        throw new Error("The selected draw was not persisted.");
      }
      const rejected = await engine.rejectDraw({
        drawId: selectedDrawId,
        actorId,
        reasonCode: "OPERATOR_REJECTED",
        reasonNote: "Ditolak untuk menguji recovery dan redraw.",
      });
      expect(rejected.status).toBe("REJECTED");
      const rejectedPresentation =
        await operator.getEventForPresentation(eventId);
      expect(rejectedPresentation?.latestDraw).toMatchObject({
        id: selectedDrawId,
        status: "REJECTED",
        couponNumber: recovered?.draw?.couponNumber,
      });

      const redrawResult = await operator.startOperatorDraw({
        eventId,
        actorId,
        idempotencyKey: randomUUID(),
      });
      expect(redrawResult).toBe("STARTED");
      const redrawn = await operator.getOperatorSnapshot(eventId);
      expect(redrawn?.draw).toMatchObject({
        status: "SELECTED",
        poolSize: 1,
      });
      expect(redrawn?.draw?.id).not.toBe(selectedDrawId);
      expect(redrawn?.draw?.couponNumber).not.toBe(
        recovered?.draw?.couponNumber,
      );
      const redrawDrawId = redrawn?.draw?.id;
      if (!redrawDrawId) {
        throw new Error("The redraw result was not persisted.");
      }

      await db.transaction((tx) =>
        engine.confirmDrawInTransaction(tx, {
          drawId: redrawDrawId,
          actorId,
        }),
      );
      const confirmedPresentation =
        await operator.getEventForPresentation(eventId);
      expect(confirmedPresentation?.latestDraw).toMatchObject({
        id: redrawDrawId,
        status: "CONFIRMED",
      });
      await db.transaction((tx) =>
        engine.finalizeDrawInTransaction(tx, {
          drawId: redrawDrawId,
          actorId,
        }),
      );

      const completed = await operator.getOperatorSnapshot(eventId);
      expect(completed).toMatchObject({
        remainingSlots: 0,
        nextSlot: null,
        draw: null,
      });
      const presentation = await operator.getEventForPresentation(eventId);
      expect(presentation?.latestWinner).toMatchObject({
        drawId: redrawDrawId,
        prizeName: "Hadiah operator",
      });
      expect(presentation?.latestDraw).toMatchObject({
        id: redrawDrawId,
        status: "FINALIZED",
      });
    } finally {
      await db.transaction(async (tx) => {
        await tx
          .delete(schema.auditLogs)
          .where(eq(schema.auditLogs.eventId, eventId));
        await tx
          .delete(schema.winners)
          .where(eq(schema.winners.eventId, eventId));
        await tx
          .delete(schema.draws)
          .where(
            inArray(
              schema.draws.sessionId,
              tx
                .select({ id: schema.drawSessions.id })
                .from(schema.drawSessions)
                .where(eq(schema.drawSessions.eventId, eventId)),
            ),
          );
        await tx.delete(schema.events).where(eq(schema.events.id, eventId));
      });
    }
  });

  it("serializes concurrent requests so a prize slot is selected once", async () => {
    const { drizzle, schema, db, engine } = await loadDatabaseModules();
    const { and, count, eq, inArray } = drizzle;
    const eventId = randomUUID();
    const sessionId = randomUUID();
    const prizeId = randomUUID();
    const slotId = randomUUID();
    const couponId = randomUUID();
    const actorId = randomUUID();

    try {
      await db.transaction(async (tx) => {
        await tx.insert(schema.events).values({
          id: eventId,
          title: "Draw concurrency integration",
          slug: `draw-concurrency-${eventId}`,
          status: "LOCKED",
        });
        await tx.insert(schema.eventConfigs).values({
          eventId,
          couponFormat: {
            preserveLeadingZeros: true,
            duplicatePolicy: "REJECT",
          },
          allowRepeatWinner: false,
          drawStrategy: "RANDOM",
          blockStrategy: null,
          animationConfig: { revealMode: "LEFT_TO_RIGHT" },
        });
        await tx.insert(schema.coupons).values({
          id: couponId,
          eventId,
          couponNumber: "0099",
          normalizedNumber: "0099",
          status: "ACTIVE",
        });
        await tx.insert(schema.prizes).values({
          id: prizeId,
          eventId,
          name: "Hadiah concurrency",
          category: "UTAMA",
          tier: 1,
          quantity: 1,
          drawOrder: 1,
          status: "ACTIVE",
        });
        await tx.insert(schema.prizeSlots).values({
          id: slotId,
          prizeId,
          slotNumber: 1,
        });
        await tx.insert(schema.drawSessions).values({
          id: sessionId,
          eventId,
          status: "OPEN",
          configSnapshot: { drawStrategy: "RANDOM" },
        });
      });

      const outcomes = await Promise.allSettled([
        engine.executeRandomDraw({
          sessionId,
          prizeSlotId: slotId,
          idempotencyKey: randomUUID(),
          actorId,
        }),
        engine.executeRandomDraw({
          sessionId,
          prizeSlotId: slotId,
          idempotencyKey: randomUUID(),
          actorId,
        }),
      ]);
      const successes = outcomes.filter(
        (outcome) => outcome.status === "fulfilled",
      );
      const failures = outcomes.filter(
        (outcome) => outcome.status === "rejected",
      );

      expect(successes).toHaveLength(1);
      expect(failures).toHaveLength(1);
      if (failures[0]?.status === "rejected") {
        expect(failures[0].reason).toMatchObject({
          code: "PRIZE_SLOT_ALREADY_DRAWN",
        });
      }

      const [drawCount] = await db
        .select({ total: count() })
        .from(schema.draws)
        .where(
          and(
            eq(schema.draws.sessionId, sessionId),
            eq(schema.draws.prizeSlotId, slotId),
          ),
        );
      expect(drawCount?.total).toBe(1);
    } finally {
      await db.transaction(async (tx) => {
        await tx
          .delete(schema.auditLogs)
          .where(eq(schema.auditLogs.eventId, eventId));
        await tx
          .delete(schema.draws)
          .where(
            inArray(
              schema.draws.sessionId,
              tx
                .select({ id: schema.drawSessions.id })
                .from(schema.drawSessions)
                .where(eq(schema.drawSessions.eventId, eventId)),
            ),
          );
        await tx.delete(schema.events).where(eq(schema.events.id, eventId));
      });
    }
  });
});
