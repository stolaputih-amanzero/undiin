"use server";

import { randomBytes, randomUUID } from "node:crypto";
import { and, count, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  auditLogs,
  couponImports,
  coupons,
  eventConfigs,
  events,
  prizes,
  prizeSlots,
} from "@/db/schema";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/require-role";
import {
  readEventForm,
  type EventFormState,
  type EventFormValues,
} from "./form-schema";
import {
  buildHybridBlockStrategy,
  getHybridCategories,
  isHybridBlockStrategy,
} from "./draw-strategy";
import { getEventReadiness } from "./readiness";
import { z } from "zod";

function createSlug(title: string): string {
  const base =
    title
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 180) || "acara";

  return `${base}-${randomUUID().slice(0, 8)}`;
}

function formError(
  result: ReturnType<typeof readEventForm>,
): EventFormState | null {
  if (result.success) {
    return null;
  }

  return {
    error: "Periksa kembali data yang dimasukkan.",
    fieldErrors: result.error.flatten().fieldErrors,
  };
}

function eventValues(values: EventFormValues) {
  return {
    title: values.title,
    location: values.location,
    description: values.description,
    eventAt: values.eventAt,
  };
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)
  );
}

export async function createEvent(
  _previousState: EventFormState,
  formData: FormData,
): Promise<EventFormState> {
  const actor = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  const parsed = readEventForm(formData);
  const error = formError(parsed);

  if (error || !parsed.success) {
    return error ?? { error: "Data acara tidak valid." };
  }

  const values = eventValues(parsed.data);
  const [event] = await db.transaction(async (tx) => {
    const [createdEvent] = await tx
      .insert(events)
      .values({
        ...values,
        slug: createSlug(values.title),
        presentationToken: randomBytes(20).toString("base64url"),
        createdBy: actor.id,
      })
      .returning();

    await tx.insert(eventConfigs).values({
      eventId: createdEvent.id,
      couponFormat: {
        preserveLeadingZeros: true,
        duplicatePolicy: "REJECT",
      },
      allowRepeatWinner: parsed.data.allowRepeatWinner,
      drawStrategy: "RANDOM",
      animationConfig: {
        revealMode: "LEFT_TO_RIGHT",
        soundEnabled: true,
        confettiEnabled: true,
      },
    });

    await tx.insert(auditLogs).values({
      eventId: createdEvent.id,
      actorId: actor.id,
      action: "EVENT_CREATED",
      entityType: "event",
      entityId: createdEvent.id,
      afterJson: {
        title: createdEvent.title,
        description: createdEvent.description,
        eventAt: createdEvent.eventAt?.toISOString() ?? null,
        allowRepeatWinner: parsed.data.allowRepeatWinner,
      },
    });

    return [createdEvent];
  });

  revalidatePath("/events");
  redirect(`/events/${event.id}`);
}

export async function updateEvent(
  _previousState: EventFormState,
  formData: FormData,
): Promise<EventFormState> {
  const actor = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  const eventId = formData.get("eventId");

  if (!isUuid(eventId)) {
    return { error: "ID acara tidak valid." };
  }

  const parsed = readEventForm(formData);
  const error = formError(parsed);

  if (error || !parsed.success) {
    return error ?? { error: "Data acara tidak valid." };
  }

  const values = eventValues(parsed.data);
  const outcome = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(events)
      .where(eq(events.id, eventId))
      .limit(1);

    if (!existing) {
      return "NOT_FOUND" as const;
    }

    if (existing.status !== "DRAFT" && existing.status !== "READY") {
      return "NOT_EDITABLE" as const;
    }

    const [updated] = await tx
      .update(events)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(eq(events.id, eventId), inArray(events.status, ["DRAFT", "READY"])),
      )
      .returning();

    if (!updated) {
      return "NOT_EDITABLE" as const;
    }

    const [config] = await tx
      .update(eventConfigs)
      .set({
        allowRepeatWinner: parsed.data.allowRepeatWinner,
        configVersion: sql`${eventConfigs.configVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(eventConfigs.eventId, eventId))
      .returning({ id: eventConfigs.id });

    if (!config) {
      await tx.insert(eventConfigs).values({
        eventId,
        couponFormat: {
          preserveLeadingZeros: true,
          duplicatePolicy: "REJECT",
        },
        allowRepeatWinner: parsed.data.allowRepeatWinner,
        drawStrategy: "RANDOM",
        animationConfig: {
          revealMode: "LEFT_TO_RIGHT",
          soundEnabled: true,
          confettiEnabled: true,
        },
      });
    }

    await tx.insert(auditLogs).values({
      eventId,
      actorId: actor.id,
      action: "EVENT_UPDATED",
      entityType: "event",
      entityId: eventId,
      beforeJson: {
        title: existing.title,
        location: existing.location,
        description: existing.description,
        eventAt: existing.eventAt?.toISOString() ?? null,
      },
      afterJson: {
        title: updated.title,
        location: updated.location,
        description: updated.description,
        eventAt: updated.eventAt?.toISOString() ?? null,
        allowRepeatWinner: parsed.data.allowRepeatWinner,
      },
    });

    return "UPDATED" as const;
  });

  if (outcome === "NOT_FOUND") {
    return { error: "Acara tidak ditemukan." };
  }

  if (outcome === "NOT_EDITABLE") {
    return {
      error: "Acara yang sudah dikunci atau berjalan tidak dapat diubah.",
    };
  }

  revalidatePath("/events");
  revalidatePath(`/events/${eventId}`);
  redirect(`/events/${eventId}`);
}

export async function saveDrawStrategy(
  _previousState: EventFormState,
  formData: FormData,
): Promise<EventFormState> {
  const actor = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  const parsed = z
    .object({
      eventId: z.uuid(),
      drawStrategy: z.enum(["RANDOM", "HYBRID"]),
      hybridCategories: z.string().trim().max(300).optional(),
    })
    .safeParse({
      eventId: formData.get("eventId"),
      drawStrategy: formData.get("drawStrategy"),
      hybridCategories: formData.get("hybridCategories") ?? undefined,
    });

  if (!parsed.success) {
    return { error: "Strategi undian tidak valid." };
  }

  const { eventId, drawStrategy } = parsed.data;
  const rawCategories = (parsed.data.hybridCategories ?? "Hiburan")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const nextBlockStrategy =
    drawStrategy === "HYBRID" ? buildHybridBlockStrategy(rawCategories) : null;

  const outcome = await db.transaction(async (tx) => {
    const [event] = await tx
      .select()
      .from(events)
      .where(eq(events.id, eventId))
      .for("update")
      .limit(1);

    if (!event) {
      return "NOT_FOUND" as const;
    }
    if (event.status !== "DRAFT" && event.status !== "READY") {
      return "NOT_EDITABLE" as const;
    }

    const [config] = await tx
      .select()
      .from(eventConfigs)
      .where(eq(eventConfigs.eventId, eventId))
      .for("update")
      .limit(1);

    if (!config) {
      return "CONFIG_NOT_FOUND" as const;
    }

    const prevCategories = getHybridCategories(config.blockStrategy).join(",");
    const nextCategories = nextBlockStrategy
      ? getHybridCategories(nextBlockStrategy).join(",")
      : "";
    if (config.drawStrategy === drawStrategy) {
      if (
        (drawStrategy === "RANDOM" && config.blockStrategy === null) ||
        (isHybridBlockStrategy(config.blockStrategy) &&
          prevCategories === nextCategories)
      ) {
        return "UNCHANGED" as const;
      }
    }

    const blockStrategy = nextBlockStrategy;
    const [updated] = await tx
      .update(eventConfigs)
      .set({
        drawStrategy,
        blockStrategy,
        configVersion: sql`${eventConfigs.configVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(eventConfigs.id, config.id))
      .returning();

    await tx.insert(auditLogs).values({
      eventId,
      actorId: actor.id,
      action: "EVENT_DRAW_STRATEGY_UPDATED",
      entityType: "event_config",
      entityId: config.id,
      beforeJson: {
        drawStrategy: config.drawStrategy,
        blockStrategy: config.blockStrategy,
      },
      afterJson: {
        drawStrategy: updated.drawStrategy,
        blockStrategy: updated.blockStrategy,
      },
    });

    return "UPDATED" as const;
  });

  if (outcome === "NOT_FOUND") {
    return { error: "Acara tidak ditemukan." };
  }
  if (outcome === "NOT_EDITABLE") {
    return { error: "Strategi tidak dapat diubah setelah acara dikunci." };
  }
  if (outcome === "CONFIG_NOT_FOUND") {
    return { error: "Pengaturan acara belum tersedia." };
  }

  revalidatePath("/events");
  revalidatePath(`/events/${eventId}`);
  revalidatePath(`/events/${eventId}/settings`);
  return {
    success:
      outcome === "UNCHANGED"
        ? "Strategi undian tidak berubah."
        : "Strategi undian berhasil disimpan.",
  };
}

export async function saveAnimationSettings(
  _previousState: EventFormState,
  formData: FormData,
): Promise<EventFormState> {
  const actor = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  const booleanValue = z
    .enum(["true", "false"])
    .transform((value) => value === "true");
  const parsed = z
    .object({
      eventId: z.uuid(),
      soundEnabled: booleanValue,
      confettiEnabled: booleanValue,
    })
    .safeParse({
      eventId: formData.get("eventId"),
      soundEnabled: formData.get("soundEnabled"),
      confettiEnabled: formData.get("confettiEnabled"),
    });

  if (!parsed.success) {
    return { error: "Pengaturan animasi tidak valid." };
  }

  const { eventId, soundEnabled, confettiEnabled } = parsed.data;
  const outcome = await db.transaction(async (tx) => {
    const [event] = await tx
      .select()
      .from(events)
      .where(eq(events.id, eventId))
      .for("update")
      .limit(1);

    if (!event) {
      return "NOT_FOUND" as const;
    }
    if (event.status !== "DRAFT" && event.status !== "READY") {
      return "NOT_EDITABLE" as const;
    }

    const [config] = await tx
      .select()
      .from(eventConfigs)
      .where(eq(eventConfigs.eventId, eventId))
      .for("update")
      .limit(1);

    if (!config) {
      return "CONFIG_NOT_FOUND" as const;
    }

    const before = config.animationConfig;
    const animationConfig = {
      ...before,
      revealMode: "LEFT_TO_RIGHT",
      soundEnabled,
      confettiEnabled,
    };

    if (
      before.revealMode === animationConfig.revealMode &&
      before.soundEnabled === soundEnabled &&
      before.confettiEnabled === confettiEnabled
    ) {
      return "UNCHANGED" as const;
    }

    const [updated] = await tx
      .update(eventConfigs)
      .set({
        animationConfig,
        configVersion: sql`${eventConfigs.configVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(eventConfigs.id, config.id))
      .returning();

    await tx.insert(auditLogs).values({
      eventId,
      actorId: actor.id,
      action: "EVENT_ANIMATION_SETTINGS_UPDATED",
      entityType: "event_config",
      entityId: config.id,
      beforeJson: { animationConfig: before },
      afterJson: { animationConfig: updated.animationConfig },
    });

    return "UPDATED" as const;
  });

  if (outcome === "NOT_FOUND") {
    return { error: "Acara tidak ditemukan." };
  }
  if (outcome === "NOT_EDITABLE") {
    return { error: "Animasi tidak dapat diubah setelah acara dikunci." };
  }
  if (outcome === "CONFIG_NOT_FOUND") {
    return { error: "Pengaturan acara belum tersedia." };
  }

  revalidatePath(`/events/${eventId}`);
  revalidatePath(`/events/${eventId}/settings`);
  return {
    success:
      outcome === "UNCHANGED"
        ? "Pengaturan animasi tidak berubah."
        : "Pengaturan animasi berhasil disimpan.",
  };
}

export async function lockEvent(
  _previousState: EventFormState,
  formData: FormData,
): Promise<EventFormState> {
  const actor = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  const eventId = z.uuid().safeParse(formData.get("eventId"));

  if (!eventId.success) {
    return { error: "ID acara tidak valid." };
  }

  const result = await db.transaction(async (tx) => {
    const [event] = await tx
      .select()
      .from(events)
      .where(eq(events.id, eventId.data))
      .for("update")
      .limit(1);

    if (!event) {
      return { error: "Acara tidak ditemukan." } as const;
    }
    if (event.status !== "DRAFT" && event.status !== "READY") {
      return {
        error: "Acara tidak berada pada status yang dapat dikunci.",
      } as const;
    }

    const [configRows, couponCountRows, unresolvedImportRows, activePrizeRows] =
      await Promise.all([
        tx
          .select()
          .from(eventConfigs)
          .where(eq(eventConfigs.eventId, event.id))
          .limit(1),
        tx
          .select({ total: count() })
          .from(coupons)
          .where(
            and(eq(coupons.eventId, event.id), eq(coupons.status, "ACTIVE")),
          ),
        tx
          .select({ total: count() })
          .from(couponImports)
          .where(
            and(
              eq(couponImports.eventId, event.id),
              inArray(couponImports.status, [
                "PENDING",
                "VALIDATING",
                "VALID",
                "INVALID",
              ]),
            ),
          ),
        tx
          .select({
            drawOrder: prizes.drawOrder,
            category: prizes.category,
            tier: prizes.tier,
            quantity: prizes.quantity,
            slotCount: count(prizeSlots.id),
          })
          .from(prizes)
          .leftJoin(prizeSlots, eq(prizeSlots.prizeId, prizes.id))
          .where(and(eq(prizes.eventId, event.id), eq(prizes.status, "ACTIVE")))
          .groupBy(prizes.id),
      ]);
    const [config] = configRows;
    const [couponCount] = couponCountRows;
    const [unresolvedImportCount] = unresolvedImportRows;
    const [unassignedCouponCount] = await tx
      .select({ total: count() })
      .from(coupons)
      .where(
        and(
          eq(coupons.eventId, event.id),
          eq(coupons.status, "ACTIVE"),
          sql`(${coupons.blockKey} is null or btrim(${coupons.blockKey}) = '')`,
        ),
      );
    const activeBlocks = await tx
      .selectDistinct({ blockKey: coupons.blockKey })
      .from(coupons)
      .where(
        and(
          eq(coupons.eventId, event.id),
          eq(coupons.status, "ACTIVE"),
          sql`${coupons.blockKey} is not null and btrim(${coupons.blockKey}) <> ''`,
        ),
      );

    const readiness = getEventReadiness({
      title: event.title,
      couponCount: couponCount?.total ?? 0,
      unresolvedImportCount: unresolvedImportCount?.total ?? 0,
      activePrizeOrders: activePrizeRows,
      unassignedCouponCount: unassignedCouponCount?.total ?? 0,
      activeBlockCount: activeBlocks.length,
      allowRepeatWinner: config?.allowRepeatWinner,
      drawStrategy: config?.drawStrategy,
      blockStrategy: config?.blockStrategy,
    });

    if (!readiness.isReady) {
      return {
        error: `Acara belum siap dikunci: ${readiness.checks
          .filter((check) => !check.ready)
          .map((check) => check.label)
          .join(", ")}.`,
      } as const;
    }

    const now = new Date();
    const [locked] = await tx
      .update(events)
      .set({ status: "LOCKED", lockedAt: now, updatedAt: now })
      .where(
        and(
          eq(events.id, event.id),
          inArray(events.status, ["DRAFT", "READY"]),
        ),
      )
      .returning();

    if (!locked) {
      return { error: "Acara tidak dapat dikunci." } as const;
    }

    await tx.insert(auditLogs).values({
      eventId: event.id,
      actorId: actor.id,
      action: "EVENT_LOCKED",
      entityType: "event",
      entityId: event.id,
      beforeJson: { status: event.status },
      afterJson: {
        status: locked.status,
        drawStrategy: config?.drawStrategy,
        blockStrategy: config?.blockStrategy,
        allowRepeatWinner: config?.allowRepeatWinner,
      },
    });

    return { locked: true } as const;
  });

  if ("error" in result) {
    return { error: result.error };
  }

  revalidatePath("/events");
  revalidatePath(`/events/${eventId.data}`);
  redirect(`/events/${eventId.data}`);
}

export async function archiveEvent(
  _previousState: EventFormState,
  formData: FormData,
): Promise<EventFormState> {
  const actor = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  const eventId = formData.get("eventId");

  if (!isUuid(eventId)) {
    return { error: "ID acara tidak valid." };
  }
  if (formData.get("confirmArchive") !== "yes") {
    return { error: "Konfirmasi arsip wajib diberikan." };
  }

  const outcome = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(events)
      .where(eq(events.id, eventId))
      .for("update")
      .limit(1);

    if (!existing) {
      return "NOT_FOUND" as const;
    }

    if (existing.status !== "COMPLETED") {
      return "NOT_ARCHIVABLE" as const;
    }

    const [archived] = await tx
      .update(events)
      .set({ status: "ARCHIVED", updatedAt: new Date() })
      .where(and(eq(events.id, eventId), eq(events.status, "COMPLETED")))
      .returning();

    if (!archived) {
      return "NOT_ARCHIVABLE" as const;
    }

    await tx.insert(auditLogs).values({
      eventId,
      actorId: actor.id,
      action: "EVENT_ARCHIVED",
      entityType: "event",
      entityId: eventId,
      beforeJson: { status: existing.status },
      afterJson: { status: archived.status },
    });

    return "ARCHIVED" as const;
  });

  if (outcome === "NOT_FOUND") {
    return { error: "Acara tidak ditemukan." };
  }

  if (outcome === "NOT_ARCHIVABLE") {
    return {
      error: "Hanya acara yang sudah selesai dapat diarsipkan.",
    };
  }

  revalidatePath("/events");
  redirect("/events");
}

export async function rotatePresentationToken(
  eventId: string,
): Promise<{ token?: string; error?: string }> {
  const actor = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  if (!isUuid(eventId)) {
    return { error: "ID acara tidak valid." };
  }

  const nextToken = randomBytes(20).toString("base64url");
  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: events.id, status: events.status })
      .from(events)
      .where(eq(events.id, eventId))
      .for("update")
      .limit(1);

    if (!existing) {
      return null;
    }

    await tx
      .update(events)
      .set({ presentationToken: nextToken, updatedAt: new Date() })
      .where(eq(events.id, eventId));

    await tx.insert(auditLogs).values({
      eventId,
      actorId: actor.id,
      action: "PRESENTATION_TOKEN_ROTATED",
      entityType: "event",
      entityId: eventId,
    });

    return nextToken;
  });

  if (!updated) {
    return { error: "Acara tidak ditemukan." };
  }

  revalidatePath(`/events/${eventId}`);
  revalidatePath(`/events/${eventId}/settings`);
  return { token: updated };
}

const stageBrandingSchema = z.object({
  eventId: z.string().uuid(),
  preset: z.enum([
    "royal-obsidian",
    "emerald-prestige",
    "crimson-celebration",
    "sapphire-broadcast",
  ]),
  tagline: z.string().trim().max(160),
});

export async function updateStageBranding(
  _previousState: EventFormState,
  formData: FormData,
): Promise<EventFormState> {
  const actor = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  const parsed = stageBrandingSchema.safeParse({
    eventId: formData.get("eventId"),
    preset: formData.get("preset"),
    tagline: formData.get("tagline") ?? "",
  });

  if (!parsed.success) {
    return { error: "Pilih tema panggung dan pastikan tagline maksimal 160 karakter." };
  }

  const { eventId, preset, tagline } = parsed.data;
  const themeJson = {
    preset,
    tagline: tagline || "Rayakan kebersamaan, bawa pulang hadiah istimewa.",
  };

  const outcome = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: events.id, status: events.status, themeJson: events.themeJson })
      .from(events)
      .where(eq(events.id, eventId))
      .for("update")
      .limit(1);

    if (!existing) {
      return "NOT_FOUND" as const;
    }
    if (existing.status !== "DRAFT" && existing.status !== "READY") {
      return "LOCKED" as const;
    }

    await tx
      .update(events)
      .set({ themeJson, updatedAt: new Date() })
      .where(eq(events.id, eventId));

    await tx.insert(auditLogs).values({
      eventId,
      actorId: actor.id,
      action: "EVENT_THEME_UPDATED",
      entityType: "event",
      entityId: eventId,
      beforeJson: existing.themeJson,
      afterJson: themeJson,
    });

    return "UPDATED" as const;
  });

  if (outcome === "NOT_FOUND") {
    return { error: "Acara tidak ditemukan." };
  }
  if (outcome === "LOCKED") {
    return { error: "Tema panggung tidak dapat diubah setelah acara dikunci." };
  }

  revalidatePath(`/events/${eventId}`);
  revalidatePath(`/events/${eventId}/settings`);
  revalidatePath(`/presentation/${eventId}`);
  return { success: "Tema dan identitas panggung berhasil disimpan." };
}

export async function duplicateEvent(
  eventId: string,
): Promise<{ error?: string }> {
  const actor = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  if (!isUuid(eventId)) {
    return { error: "ID acara tidak valid." };
  }

  const clonedId = await db.transaction(async (tx) => {
    const [source] = await tx
      .select()
      .from(events)
      .where(eq(events.id, eventId))
      .limit(1);
    if (!source) {
      return null;
    }

    const [sourceConfig] = await tx
      .select()
      .from(eventConfigs)
      .where(eq(eventConfigs.eventId, source.id))
      .limit(1);

    const sourcePrizes = await tx
      .select()
      .from(prizes)
      .where(and(eq(prizes.eventId, source.id), eq(prizes.status, "ACTIVE")));

    const baseTitle = `${source.title} (Salinan)`.slice(0, 200);
    const [createdEvent] = await tx
      .insert(events)
      .values({
        title: baseTitle,
        slug: createSlug(baseTitle),
        description: source.description,
        location: source.location,
        status: "DRAFT",
        logoUrl: source.logoUrl,
        themeJson: source.themeJson,
        presentationToken: randomBytes(20).toString("base64url"),
        createdBy: actor.id,
      })
      .returning();

    await tx.insert(eventConfigs).values({
      eventId: createdEvent.id,
      couponFormat: sourceConfig?.couponFormat ?? {
        preserveLeadingZeros: true,
        duplicatePolicy: "REJECT",
      },
      allowRepeatWinner: sourceConfig?.allowRepeatWinner ?? false,
      drawStrategy: sourceConfig?.drawStrategy ?? "RANDOM",
      blockStrategy: sourceConfig?.blockStrategy ?? null,
      animationConfig: sourceConfig?.animationConfig ?? {
        revealMode: "LEFT_TO_RIGHT",
        soundEnabled: true,
        confettiEnabled: true,
      },
    });

    for (const prize of sourcePrizes) {
      const [createdPrize] = await tx
        .insert(prizes)
        .values({
          eventId: createdEvent.id,
          name: prize.name,
          description: prize.description,
          imageUrl: prize.imageUrl,
          category: prize.category,
          tier: prize.tier,
          quantity: prize.quantity,
          drawOrder: prize.drawOrder,
          status: "ACTIVE",
          eligibilityRule: prize.eligibilityRule,
        })
        .returning();

      if (prize.quantity > 0) {
        const slotRows = Array.from({ length: prize.quantity }, (_, idx) => ({
          prizeId: createdPrize.id,
          slotNumber: idx + 1,
        }));
        await tx.insert(prizeSlots).values(slotRows);
      }
    }

    await tx.insert(auditLogs).values({
      eventId: createdEvent.id,
      actorId: actor.id,
      action: "EVENT_DUPLICATED",
      entityType: "event",
      entityId: createdEvent.id,
      afterJson: {
        sourceEventId: source.id,
        sourceTitle: source.title,
        copiedPrizes: sourcePrizes.length,
      },
    });

    return createdEvent.id;
  });

  if (!clonedId) {
    return { error: "Acara sumber tidak ditemukan." };
  }

  revalidatePath("/events");
  redirect(`/events/${clonedId}`);
}
