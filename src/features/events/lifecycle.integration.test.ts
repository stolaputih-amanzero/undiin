import { randomUUID } from "node:crypto";
import { config as loadDotEnv } from "dotenv";
import ExcelJS from "exceljs";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
}));

vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

const integrationEnabled = process.env.DRAW_ENGINE_INTEGRATION_TESTS === "1";
if (integrationEnabled && !process.env.DATABASE_URL) {
  loadDotEnv({ path: ".env.local", quiet: true });
  loadDotEnv({ quiet: true });
}

async function captureRedirect(action: () => Promise<unknown>) {
  try {
    await action();
  } catch (error) {
    const match = String(error).match(/NEXT_REDIRECT:(.*)$/);
    if (match) return match[1];
    throw error;
  }
  throw new Error("Expected the server action to redirect.");
}

describe.skipIf(!integrationEnabled)("event lifecycle integration", () => {
  beforeEach(() => {
    mocks.auth.mockResolvedValue({
      user: {
        id: "00000000-0000-4000-8000-000000000001",
        role: "ADMIN",
      },
    });
  });

  it("keeps draw, official results, corrections, and archived writes consistent", async () => {
    const [
      drizzle,
      schema,
      database,
      eventActions,
      prizeActions,
      completionActions,
      correctionActions,
      importRoute,
      importDetailRoute,
      confirmImportRoute,
      couponRoute,
      operatorRoute,
      confirmDrawRoute,
      rejectDrawRoute,
      finalizeDrawRoute,
      resultsRoute,
      printPage,
    ] = await Promise.all([
      import("drizzle-orm"),
      import("../../db/schema"),
      import("../../lib/db"),
      import("./actions"),
      import("../prizes/actions"),
      import("./completion-actions"),
      import("./winner-correction-actions"),
      import("../../app/api/events/[eventId]/coupon-imports/route"),
      import("../../app/api/events/[eventId]/coupon-imports/[importId]/route"),
      import("../../app/api/events/[eventId]/coupon-imports/[importId]/confirm/route"),
      import("../../app/api/events/[eventId]/coupons/[couponId]/route"),
      import("../../app/api/events/[eventId]/operator/route"),
      import("../../app/api/draws/[drawId]/confirm/route"),
      import("../../app/api/draws/[drawId]/reject/route"),
      import("../../app/api/draws/[drawId]/finalize/route"),
      import("../../app/api/events/[eventId]/results/route"),
      import("../../app/events/[eventId]/results/print/page"),
    ]);
    const { and, eq, inArray } = drizzle;
    const { db } = database;
    const eventTitle = `Lifecycle ${randomUUID()}`;
    let eventId: string | undefined;

    try {
      const createForm = new FormData();
      createForm.set("title", eventTitle);
      createForm.set("description", "End-to-end lifecycle integration");
      createForm.set("eventAt", "");
      createForm.set("allowRepeatWinner", "false");
      const redirectPath = await captureRedirect(() =>
        eventActions.createEvent({}, createForm),
      );
      eventId = redirectPath.match(/^\/events\/([0-9a-f-]+)$/i)?.[1];
      expect(eventId).toBeTruthy();

      const prizeForm = new FormData();
      prizeForm.set("eventId", eventId!);
      prizeForm.set("name", "Hadiah lifecycle");
      prizeForm.set("category", "Utama");
      prizeForm.set("tier", "1");
      prizeForm.set("quantity", "1");
      prizeForm.set("drawOrder", "1");
      prizeForm.set("status", "ACTIVE");
      expect(await prizeActions.savePrize({}, prizeForm)).toMatchObject({
        success: expect.any(String),
      });

      const uploadForm = new FormData();
      uploadForm.set(
        "file",
        new File(
          [
            "coupon_number,holder_name,block_key\r\n0001,Peserta Satu,A\r\n0002,Peserta Dua,B\r\n",
          ],
          "coupons.csv",
          { type: "text/csv" },
        ),
      );
      uploadForm.set(
        "mapping",
        JSON.stringify({
          couponNumber: "coupon_number",
          holderName: "holder_name",
          blockKey: "block_key",
        }),
      );
      uploadForm.set("blockMode", "column");
      const uploaded = await importRoute.POST(
        new Request("http://localhost", { method: "POST", body: uploadForm }),
        { params: Promise.resolve({ eventId: eventId! }) },
      );
      expect(uploaded.status).toBe(201);
      const importResult = (await uploaded.json()) as { importId: string };
      expect(importResult.importId).toBeTruthy();

      const confirmedImport = await confirmImportRoute.POST(
        new Request("http://localhost", { method: "POST" }),
        {
          params: Promise.resolve({
            eventId: eventId!,
            importId: importResult.importId,
          }),
        },
      );
      expect(confirmedImport.status).toBe(200);
      expect(await confirmedImport.json()).toMatchObject({ importedRows: 2 });

      const readiness = await import("./readiness").then(
        ({ getEventReadiness }) =>
          getEventReadiness({
            title: eventTitle,
            couponCount: 2,
            unresolvedImportCount: 0,
            activePrizeOrders: [
              {
                drawOrder: 1,
                category: "Utama",
                tier: 1,
                quantity: 1,
                slotCount: 1,
              },
            ],
            unassignedCouponCount: 0,
            activeBlockCount: 2,
            allowRepeatWinner: false,
            drawStrategy: "RANDOM",
            blockStrategy: null,
          }),
      );
      expect(readiness.isReady).toBe(true);

      const lockForm = new FormData();
      lockForm.set("eventId", eventId!);
      expect(
        await captureRedirect(() => eventActions.lockEvent({}, lockForm)),
      ).toBe(`/events/${eventId}`);

      const eventRow = await db
        .select({ status: schema.events.status })
        .from(schema.events)
        .where(eq(schema.events.id, eventId!))
        .limit(1);
      expect(eventRow[0]?.status).toBe("LOCKED");

      const started = await operatorRoute.POST(
        new Request("http://localhost", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ idempotencyKey: randomUUID() }),
        }),
        { params: Promise.resolve({ eventId: eventId! }) },
      );
      expect(started.status).toBe(200);
      const selected = (await started.json()) as {
        draw: { id: string; status: string };
      };
      expect(selected.draw.status).toBe("SELECTED");

      const confirmation = await confirmDrawRoute.POST(
        new Request("http://localhost", { method: "POST" }),
        { params: Promise.resolve({ drawId: selected.draw.id }) },
      );
      expect(confirmation.status).toBe(200);
      expect(await confirmation.json()).toMatchObject({
        draw: { status: "CONFIRMED" },
      });
      const finalization = await finalizeDrawRoute.POST(
        new Request("http://localhost", { method: "POST" }),
        { params: Promise.resolve({ drawId: selected.draw.id }) },
      );
      expect(finalization.status).toBe(200);
      const finalized = (await finalization.json()) as {
        draw: { winnerId: string; status: string };
      };
      expect(finalized.draw.status).toBe("FINALIZED");

      const completionForm = new FormData();
      completionForm.set("eventId", eventId!);
      const completed = await completionActions.completeEvent(
        {},
        completionForm,
      );
      expect(completed).toMatchObject({ success: expect.any(String) });

      const beforeCorrection = await import("./results-data").then(
        ({ getEventResults }) => getEventResults(eventId!),
      );
      expect(beforeCorrection?.winners).toHaveLength(1);
      expect(beforeCorrection?.winners[0]?.id).toBe(finalized.draw.winnerId);
      expect(beforeCorrection?.event.status).toBe("COMPLETED");
      const canonicalWinner = beforeCorrection?.winners[0];
      if (!canonicalWinner) {
        throw new Error("Expected one canonical winner after finalization.");
      }
      const winnerCouponNumber = canonicalWinner.couponNumber;

      for (const format of ["csv", "xlsx"] as const) {
        const exportResponse = await resultsRoute.GET(
          new Request(
            `http://localhost/api/events/${eventId}/results?format=${format}`,
          ),
          { params: Promise.resolve({ eventId: eventId! }) },
        );
        expect(exportResponse.status).toBe(200);
        if (format === "csv") {
          expect(await exportResponse.text()).toContain(winnerCouponNumber);
        } else {
          const workbook = new ExcelJS.Workbook();
          await workbook.xlsx.load(await exportResponse.arrayBuffer());
          expect(workbook.getWorksheet("Pemenang")?.getCell("C2").value).toBe(
            winnerCouponNumber,
          );
        }
      }

      const printBeforeCorrection = await printPage.default({
        params: Promise.resolve({ eventId: eventId! }),
      });
      const printHtmlBeforeCorrection = renderToStaticMarkup(
        printBeforeCorrection,
      );
      expect(printHtmlBeforeCorrection).toContain("HASIL UNDIAN BERHADIAH");
      expect(printHtmlBeforeCorrection).toContain(winnerCouponNumber);

      const blankReasonForm = new FormData();
      blankReasonForm.set("eventId", eventId!);
      blankReasonForm.set("winnerId", finalized.draw.winnerId);
      blankReasonForm.set("reason", "  ");
      expect(
        await correctionActions.voidFinalWinner({}, blankReasonForm),
      ).toMatchObject({ error: expect.any(String) });

      const correctionForm = new FormData();
      correctionForm.set("eventId", eventId!);
      correctionForm.set("winnerId", finalized.draw.winnerId);
      correctionForm.set("reason", "Hasil dikoreksi untuk uji integritas.");
      mocks.auth.mockResolvedValue({
        user: {
          id: "00000000-0000-4000-8000-000000000003",
          role: "OPERATOR",
        },
      });
      await expect(
        correctionActions.voidFinalWinner({}, correctionForm),
      ).rejects.toThrow("FORBIDDEN");
      mocks.auth.mockResolvedValue({
        user: {
          id: "00000000-0000-4000-8000-000000000001",
          role: "ADMIN",
        },
      });
      expect(
        await correctionActions.voidFinalWinner({}, correctionForm),
      ).toMatchObject({ success: expect.any(String) });

      const [correctedWinner] = await db
        .select({
          status: schema.winners.status,
          voidReason: schema.winners.voidReason,
          drawId: schema.winners.drawId,
        })
        .from(schema.winners)
        .where(eq(schema.winners.id, finalized.draw.winnerId))
        .limit(1);
      expect(correctedWinner).toMatchObject({
        status: "VOID",
        voidReason: "Hasil dikoreksi untuk uji integritas.",
      });
      expect(correctedWinner?.drawId).toBe(selected.draw.id);

      const [reopenedEvent] = await db
        .select({ status: schema.events.status })
        .from(schema.events)
        .where(eq(schema.events.id, eventId!))
        .limit(1);
      expect(reopenedEvent?.status).toBe("RUNNING");
      const reopenedSessions = await db
        .select({ status: schema.drawSessions.status })
        .from(schema.drawSessions)
        .where(eq(schema.drawSessions.eventId, eventId!));
      expect(
        reopenedSessions.some((session) => session.status === "OPEN"),
      ).toBe(true);

      const [originalDraw] = await db
        .select({
          id: schema.draws.id,
          status: schema.draws.status,
          couponId: schema.draws.couponId,
        })
        .from(schema.draws)
        .where(eq(schema.draws.id, selected.draw.id))
        .limit(1);
      expect(originalDraw).toMatchObject({
        id: selected.draw.id,
        status: "FINALIZED",
      });
      const afterCorrection = await import("./results-data").then(
        ({ getEventResults }) => getEventResults(eventId!),
      );
      expect(afterCorrection?.winners).toHaveLength(0);
      expect(afterCorrection?.winnerCorrections).toHaveLength(1);
      expect(afterCorrection?.summary.totalWinners).toBe(0);

      const redrawn = await operatorRoute.POST(
        new Request("http://localhost", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ idempotencyKey: randomUUID() }),
        }),
        { params: Promise.resolve({ eventId: eventId! }) },
      );
      const redrawResult = await redrawn.json();
      expect(redrawn.status, JSON.stringify(redrawResult)).toBe(200);
      const replacementSelection = redrawResult as {
        draw: {
          id: string;
          status: string;
          couponNumber: string;
          slotNumber: number;
        };
      };
      expect(replacementSelection.draw).toMatchObject({
        status: "SELECTED",
        slotNumber: canonicalWinner.slotNumber,
      });
      expect(replacementSelection.draw.couponNumber).not.toBe(
        winnerCouponNumber,
      );

      const replacementConfirmation = await confirmDrawRoute.POST(
        new Request("http://localhost", { method: "POST" }),
        { params: Promise.resolve({ drawId: replacementSelection.draw.id }) },
      );
      expect(replacementConfirmation.status).toBe(200);
      const replacementFinalization = await finalizeDrawRoute.POST(
        new Request("http://localhost", { method: "POST" }),
        { params: Promise.resolve({ drawId: replacementSelection.draw.id }) },
      );
      expect(replacementFinalization.status).toBe(200);
      const completedAgain = await completionActions.completeEvent(
        {},
        completionForm,
      );
      expect(completedAgain).toMatchObject({ success: expect.any(String) });

      const afterRedraw = await import("./results-data").then(
        ({ getEventResults }) => getEventResults(eventId!),
      );
      expect(afterRedraw?.winners).toHaveLength(1);
      expect(afterRedraw?.winners[0]?.couponNumber).toBe(
        replacementSelection.draw.couponNumber,
      );
      expect(afterRedraw?.winnerCorrections).toHaveLength(1);
      expect(afterRedraw?.summary.totalWinners).toBe(1);

      const drawsBeforeArchive = await db
        .select({ id: schema.draws.id })
        .from(schema.draws)
        .innerJoin(
          schema.drawSessions,
          eq(schema.draws.sessionId, schema.drawSessions.id),
        )
        .where(eq(schema.drawSessions.eventId, eventId!));
      expect(drawsBeforeArchive).toHaveLength(2);

      const archiveForm = new FormData();
      archiveForm.set("eventId", eventId!);
      archiveForm.set("confirmArchive", "yes");
      expect(
        await captureRedirect(() => eventActions.archiveEvent({}, archiveForm)),
      ).toBe("/events");

      const archivedEvent = await db
        .select({ status: schema.events.status })
        .from(schema.events)
        .where(eq(schema.events.id, eventId!))
        .limit(1);
      expect(archivedEvent[0]?.status).toBe("ARCHIVED");

      const editForm = new FormData();
      editForm.set("eventId", eventId!);
      editForm.set("title", "Renamed archived event");
      editForm.set("description", "");
      editForm.set("eventAt", "");
      editForm.set("allowRepeatWinner", "false");
      expect(await eventActions.updateEvent({}, editForm)).toMatchObject({
        error: expect.any(String),
      });

      const archivedUpload = new FormData();
      archivedUpload.set(
        "file",
        new File(["coupon_number\r\n0003\r\n"], "archived.csv", {
          type: "text/csv",
        }),
      );
      archivedUpload.set(
        "mapping",
        JSON.stringify({ couponNumber: "coupon_number" }),
      );
      archivedUpload.set("blockMode", "none");
      const importAfterArchive = await importRoute.POST(
        new Request("http://localhost", {
          method: "POST",
          body: archivedUpload,
        }),
        { params: Promise.resolve({ eventId: eventId! }) },
      );
      expect(importAfterArchive.status).toBe(409);
      const confirmImportAfterArchive = await confirmImportRoute.POST(
        new Request("http://localhost", { method: "POST" }),
        {
          params: Promise.resolve({
            eventId: eventId!,
            importId: importResult.importId,
          }),
        },
      );
      expect(confirmImportAfterArchive.status).toBe(409);
      const cancelImportAfterArchive = await importDetailRoute.DELETE(
        new Request("http://localhost", { method: "DELETE" }),
        {
          params: Promise.resolve({
            eventId: eventId!,
            importId: importResult.importId,
          }),
        },
      );
      expect(cancelImportAfterArchive.status).toBe(409);

      const [coupon] = await db
        .select({ id: schema.coupons.id })
        .from(schema.coupons)
        .where(eq(schema.coupons.eventId, eventId!))
        .limit(1);
      const couponChange = await couponRoute.PATCH(
        new Request("http://localhost", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ status: "INACTIVE" }),
        }),
        {
          params: Promise.resolve({
            eventId: eventId!,
            couponId: coupon!.id,
          }),
        },
      );
      expect(couponChange.status).toBe(409);

      const prize = await db
        .select({ id: schema.prizes.id })
        .from(schema.prizes)
        .where(eq(schema.prizes.eventId, eventId!))
        .limit(1);
      const archivedPrizeForm = new FormData();
      archivedPrizeForm.set("eventId", eventId!);
      archivedPrizeForm.set("prizeId", prize[0]!.id);
      archivedPrizeForm.set("name", "Hadiah diubah");
      archivedPrizeForm.set("category", "Utama");
      archivedPrizeForm.set("tier", "1");
      archivedPrizeForm.set("quantity", "1");
      archivedPrizeForm.set("drawOrder", "1");
      archivedPrizeForm.set("status", "ACTIVE");
      expect(await prizeActions.savePrize({}, archivedPrizeForm)).toMatchObject(
        { error: expect.any(String) },
      );

      const drawAfterArchive = await operatorRoute.POST(
        new Request("http://localhost", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ idempotencyKey: randomUUID() }),
        }),
        { params: Promise.resolve({ eventId: eventId! }) },
      );
      expect(drawAfterArchive.status).toBe(409);
      const confirmDrawAfterArchive = await confirmDrawRoute.POST(
        new Request("http://localhost", { method: "POST" }),
        { params: Promise.resolve({ drawId: selected.draw.id }) },
      );
      expect(confirmDrawAfterArchive.status).toBe(409);
      const rejectDrawAfterArchive = await rejectDrawRoute.POST(
        new Request("http://localhost", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            reasonCode: "ARCHIVED_TEST",
            reasonNote: "Tidak boleh setelah archive.",
          }),
        }),
        { params: Promise.resolve({ drawId: selected.draw.id }) },
      );
      expect(rejectDrawAfterArchive.status).toBe(409);
      const finalizeDrawAfterArchive = await finalizeDrawRoute.POST(
        new Request("http://localhost", { method: "POST" }),
        { params: Promise.resolve({ drawId: selected.draw.id }) },
      );
      expect(finalizeDrawAfterArchive.status).toBe(409);

      const voidAfterArchive = new FormData();
      voidAfterArchive.set("eventId", eventId!);
      voidAfterArchive.set("winnerId", finalized.draw.winnerId);
      voidAfterArchive.set("reason", "Tidak boleh setelah archive.");
      expect(
        await correctionActions.voidFinalWinner({}, voidAfterArchive),
      ).toMatchObject({ error: expect.any(String) });

      for (const format of ["csv", "xlsx"] as const) {
        const exportResponse = await resultsRoute.GET(
          new Request(
            `http://localhost/api/events/${eventId}/results?format=${format}`,
          ),
          { params: Promise.resolve({ eventId: eventId! }) },
        );
        expect(exportResponse.status).toBe(200);
        expect(exportResponse.headers.get("content-disposition")).toContain(
          `.${format}`,
        );
        if (format === "csv") {
          const csv = await exportResponse.text();
          expect(csv).not.toContain(winnerCouponNumber);
          expect(csv).toContain(replacementSelection.draw.couponNumber);
        } else {
          expect(exportResponse.headers.get("content-type")).toContain(
            "spreadsheetml",
          );
          const workbook = new ExcelJS.Workbook();
          await workbook.xlsx.load(await exportResponse.arrayBuffer());
          expect(workbook.getWorksheet("Pemenang")?.rowCount).toBe(2);
          expect(workbook.getWorksheet("Pemenang")?.getCell("C2").value).toBe(
            replacementSelection.draw.couponNumber,
          );
        }
      }

      const archivedPrintPage = await printPage.default({
        params: Promise.resolve({ eventId: eventId! }),
      });
      const archivedPrintHtml = renderToStaticMarkup(archivedPrintPage);
      expect(archivedPrintHtml).toContain("ARCHIVED · HASIL COMPLETED");
      expect(archivedPrintHtml).toContain(
        replacementSelection.draw.couponNumber,
      );
      expect(archivedPrintHtml).not.toContain(winnerCouponNumber);

      const persistedCorrection = await db
        .select({ reason: schema.auditLogs.reason })
        .from(schema.auditLogs)
        .where(
          and(
            eq(schema.auditLogs.eventId, eventId!),
            eq(schema.auditLogs.action, "WINNER_VOIDED"),
          ),
        );
      expect(persistedCorrection).toEqual([
        { reason: "Hasil dikoreksi untuk uji integritas." },
      ]);
      const drawsAfterArchive = await db
        .select({ id: schema.draws.id })
        .from(schema.draws)
        .innerJoin(
          schema.drawSessions,
          eq(schema.draws.sessionId, schema.drawSessions.id),
        )
        .where(eq(schema.drawSessions.eventId, eventId!));
      expect(drawsAfterArchive).toHaveLength(drawsBeforeArchive.length);
    } finally {
      if (eventId) {
        const imports = await db
          .select({ id: schema.couponImports.id })
          .from(schema.couponImports)
          .where(eq(schema.couponImports.eventId, eventId));
        const importIds = imports.map(({ id }) => id);
        const sessions = await db
          .select({ id: schema.drawSessions.id })
          .from(schema.drawSessions)
          .where(eq(schema.drawSessions.eventId, eventId));
        const sessionIds = sessions.map(({ id }) => id);
        const prizes = await db
          .select({ id: schema.prizes.id })
          .from(schema.prizes)
          .where(eq(schema.prizes.eventId, eventId));
        const prizeIds = prizes.map(({ id }) => id);

        await db
          .delete(schema.auditLogs)
          .where(eq(schema.auditLogs.eventId, eventId));
        await db
          .delete(schema.winners)
          .where(eq(schema.winners.eventId, eventId));
        if (sessionIds.length) {
          await db
            .delete(schema.draws)
            .where(inArray(schema.draws.sessionId, sessionIds));
        }
        await db
          .delete(schema.drawSessions)
          .where(eq(schema.drawSessions.eventId, eventId));
        if (importIds.length) {
          await db
            .delete(schema.couponImportRows)
            .where(inArray(schema.couponImportRows.importId, importIds));
        }
        await db
          .delete(schema.coupons)
          .where(eq(schema.coupons.eventId, eventId));
        await db
          .delete(schema.couponImports)
          .where(eq(schema.couponImports.eventId, eventId));
        if (prizeIds.length) {
          await db
            .delete(schema.prizeSlots)
            .where(inArray(schema.prizeSlots.prizeId, prizeIds));
        }
        await db
          .delete(schema.prizes)
          .where(eq(schema.prizes.eventId, eventId));
        await db
          .delete(schema.eventConfigs)
          .where(eq(schema.eventConfigs.eventId, eventId));
        await db.delete(schema.events).where(eq(schema.events.id, eventId));
      }
    }
  });
});
