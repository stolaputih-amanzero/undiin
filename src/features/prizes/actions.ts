"use server";

import { and, count, eq, gt, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  auditLogs,
  draws,
  eventConfigs,
  events,
  prizes,
  prizeSlots,
} from "@/db/schema";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/require-role";

export type PrizeFormState = {
  error?: string;
  success?: string;
};

const quantityLimit = 25_000;
const integerField = z
  .string()
  .regex(/^\d+$/, "Masukkan bilangan bulat positif.")
  .transform(Number)
  .pipe(z.number().int().positive());
const prizeFormSchema = z.object({
  eventId: z.uuid(),
  prizeId: z.union([z.literal(""), z.uuid()]).optional(),
  name: z.string().trim().min(1).max(200),
  category: z.string().trim().max(120),
  tier: integerField.pipe(z.number().max(2_147_483_647)),
  quantity: integerField.pipe(z.number().max(quantityLimit)),
  drawOrder: integerField.pipe(z.number().max(100_000)),
  status: z.enum(["ACTIVE", "INACTIVE"]),
});
const deletePrizeSchema = z.object({
  eventId: z.uuid(),
  prizeId: z.uuid(),
});

function readFormData(formData: FormData) {
  return prizeFormSchema.safeParse({
    eventId: formData.get("eventId"),
    prizeId: formData.get("prizeId") ?? "",
    name: formData.get("name"),
    category: formData.get("category") ?? "",
    tier: formData.get("tier"),
    quantity: formData.get("quantity"),
    drawOrder: formData.get("drawOrder"),
    status: formData.get("status"),
  });
}

function revalidatePrizePages(eventId: string) {
  revalidatePath("/events");
  revalidatePath(`/events/${eventId}`);
  revalidatePath(`/events/${eventId}/prizes`);
}

async function syncPrizeSlots(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  prizeId: string,
  quantity: number,
) {
  await tx
    .delete(prizeSlots)
    .where(
      and(eq(prizeSlots.prizeId, prizeId), gt(prizeSlots.slotNumber, quantity)),
    );
  await tx.execute(sql`
    insert into prize_slots (prize_id, slot_number)
    select ${prizeId}, generated.slot_number
    from generate_series(1, ${quantity}) as generated(slot_number)
    on conflict (prize_id, slot_number) do nothing
  `);
}

export async function savePrize(
  _previousState: PrizeFormState,
  formData: FormData,
): Promise<PrizeFormState> {
  const actor = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  const parsed = readFormData(formData);
  if (!parsed.success) {
    return {
      error:
        "Periksa kembali nama, kategori, tier, jumlah slot, urutan, dan status hadiah.",
    };
  }

  const values = {
    name: parsed.data.name,
    category: parsed.data.category || null,
    tier: parsed.data.tier,
    quantity: parsed.data.quantity,
    drawOrder: parsed.data.drawOrder,
    status: parsed.data.status,
  };
  const prizeId = parsed.data.prizeId || null;

  const outcome = await db.transaction(async (tx) => {
    const [event] = await tx
      .select({ id: events.id, status: events.status })
      .from(events)
      .where(eq(events.id, parsed.data.eventId))
      .for("update")
      .limit(1);
    if (!event) {
      return "NOT_FOUND" as const;
    }
    if (event.status !== "DRAFT" && event.status !== "READY") {
      return "NOT_EDITABLE" as const;
    }

    if (prizeId) {
      const [existing] = await tx
        .select()
        .from(prizes)
        .where(and(eq(prizes.id, prizeId), eq(prizes.eventId, event.id)))
        .for("update")
        .limit(1);
      if (!existing) {
        return "PRIZE_NOT_FOUND" as const;
      }
      if (existing.status === "COMPLETED") {
        return "PRIZE_COMPLETED" as const;
      }
      if (values.quantity < existing.quantity) {
        const [usedSlot] = await tx
          .select({ id: draws.id })
          .from(draws)
          .innerJoin(prizeSlots, eq(draws.prizeSlotId, prizeSlots.id))
          .where(
            and(
              eq(prizeSlots.prizeId, existing.id),
              gt(prizeSlots.slotNumber, values.quantity),
            ),
          )
          .limit(1);
        if (usedSlot) {
          return "SLOTS_IN_USE" as const;
        }
      }

      const [updated] = await tx
        .update(prizes)
        .set({ ...values, updatedAt: new Date() })
        .where(eq(prizes.id, existing.id))
        .returning();
      await syncPrizeSlots(tx, existing.id, updated.quantity);
      await tx.insert(auditLogs).values({
        eventId: event.id,
        actorId: actor.id,
        action: "PRIZE_UPDATED",
        entityType: "prize",
        entityId: existing.id,
        beforeJson: {
          name: existing.name,
          category: existing.category,
          tier: existing.tier,
          quantity: existing.quantity,
          drawOrder: existing.drawOrder,
          status: existing.status,
        },
        afterJson: values,
      });
    } else {
      const [created] = await tx
        .insert(prizes)
        .values({ eventId: event.id, ...values })
        .returning();
      await syncPrizeSlots(tx, created.id, created.quantity);
      await tx.insert(auditLogs).values({
        eventId: event.id,
        actorId: actor.id,
        action: "PRIZE_CREATED",
        entityType: "prize",
        entityId: created.id,
        afterJson: values,
      });
    }

    await tx
      .update(eventConfigs)
      .set({
        configVersion: sql`${eventConfigs.configVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(eventConfigs.eventId, event.id));
    return "SAVED" as const;
  });

  if (outcome === "NOT_FOUND") {
    return { error: "Acara tidak ditemukan." };
  }
  if (outcome === "NOT_EDITABLE") {
    return { error: "Hadiah tidak dapat diubah setelah acara dikunci." };
  }
  if (outcome === "PRIZE_NOT_FOUND") {
    return { error: "Hadiah tidak ditemukan pada acara ini." };
  }
  if (outcome === "PRIZE_COMPLETED") {
    return { error: "Hadiah yang sudah selesai tidak dapat diubah." };
  }
  if (outcome === "SLOTS_IN_USE") {
    return {
      error:
        "Jumlah slot tidak dapat dikurangi karena sebagian slot sudah digunakan.",
    };
  }

  revalidatePrizePages(parsed.data.eventId);
  return { success: "Hadiah dan slotnya berhasil disimpan." };
}

export async function deletePrize(
  _previousState: PrizeFormState,
  formData: FormData,
): Promise<PrizeFormState> {
  const actor = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  const parsed = deletePrizeSchema.safeParse({
    eventId: formData.get("eventId"),
    prizeId: formData.get("prizeId"),
  });
  if (!parsed.success) {
    return { error: "Data hadiah tidak valid." };
  }

  const outcome = await db.transaction(async (tx) => {
    const [event] = await tx
      .select({ id: events.id, status: events.status })
      .from(events)
      .where(eq(events.id, parsed.data.eventId))
      .for("update")
      .limit(1);
    if (!event) {
      return "NOT_FOUND" as const;
    }
    if (event.status !== "DRAFT" && event.status !== "READY") {
      return "NOT_EDITABLE" as const;
    }

    const [prize] = await tx
      .select()
      .from(prizes)
      .where(
        and(eq(prizes.id, parsed.data.prizeId), eq(prizes.eventId, event.id)),
      )
      .for("update")
      .limit(1);
    if (!prize) {
      return "PRIZE_NOT_FOUND" as const;
    }
    if (prize.status === "COMPLETED") {
      return "PRIZE_COMPLETED" as const;
    }

    const [drawCount] = await tx
      .select({ total: count() })
      .from(draws)
      .leftJoin(prizeSlots, eq(draws.prizeSlotId, prizeSlots.id))
      .where(or(eq(draws.prizeId, prize.id), eq(prizeSlots.prizeId, prize.id)));
    if ((drawCount?.total ?? 0) > 0) {
      return "IN_USE" as const;
    }

    await tx.delete(prizes).where(eq(prizes.id, prize.id));
    await tx.insert(auditLogs).values({
      eventId: event.id,
      actorId: actor.id,
      action: "PRIZE_DELETED",
      entityType: "prize",
      entityId: prize.id,
      beforeJson: {
        name: prize.name,
        category: prize.category,
        tier: prize.tier,
        quantity: prize.quantity,
        drawOrder: prize.drawOrder,
        status: prize.status,
      },
    });
    await tx
      .update(eventConfigs)
      .set({
        configVersion: sql`${eventConfigs.configVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(eventConfigs.eventId, event.id));
    return "DELETED" as const;
  });

  if (outcome === "NOT_FOUND") {
    return { error: "Acara tidak ditemukan." };
  }
  if (outcome === "NOT_EDITABLE") {
    return { error: "Hadiah tidak dapat dihapus setelah acara dikunci." };
  }
  if (outcome === "PRIZE_NOT_FOUND") {
    return { error: "Hadiah tidak ditemukan pada acara ini." };
  }
  if (outcome === "PRIZE_COMPLETED") {
    return { error: "Hadiah yang sudah selesai tidak dapat dihapus." };
  }
  if (outcome === "IN_USE") {
    return {
      error: "Hadiah yang sudah digunakan dalam undian tidak dapat dihapus.",
    };
  }

  revalidatePrizePages(parsed.data.eventId);
  return { success: "Hadiah berhasil dihapus." };
}
