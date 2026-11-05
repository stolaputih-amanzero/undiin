"use server";

import { and, count, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auditLogs, users } from "@/db/schema";
import { hashPassword } from "@/lib/auth/password";
import { requireRole } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export type UserActionState = {
  error?: string;
  success?: string;
};

const userInputSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(12).max(128),
  role: z.enum(["SUPER_ADMIN", "ADMIN", "OPERATOR", "AUDITOR", "VIEWER"]),
});

const userUpdateSchema = z.object({
  userId: z.uuid(),
  role: z.enum(["SUPER_ADMIN", "ADMIN", "OPERATOR", "AUDITOR", "VIEWER"]),
  isActive: z.enum(["true", "false"]).transform((value) => value === "true"),
});

function isSuperAdmin(role: string) {
  return role === "SUPER_ADMIN";
}

export async function createUser(
  _previousState: UserActionState,
  formData: FormData,
): Promise<UserActionState> {
  const actor = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  const parsed = userInputSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    role: formData.get("role"),
  });

  if (!parsed.success) {
    return { error: "Periksa kembali nama, email, password, dan role." };
  }
  if (isSuperAdmin(parsed.data.role) && !isSuperAdmin(actor.role)) {
    return { error: "Hanya SUPER_ADMIN yang dapat membuat SUPER_ADMIN." };
  }

  const passwordHash = await hashPassword(parsed.data.password);
  const result = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended('user-administration', 0))`,
    );
    const [created] = await tx
      .insert(users)
      .values({
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash,
        role: parsed.data.role,
      })
      .onConflictDoNothing()
      .returning({ id: users.id });

    if (!created) {
      return false;
    }

    await tx.insert(auditLogs).values({
      actorId: actor.id,
      action: "USER_CREATED",
      entityType: "user",
      entityId: created.id,
      afterJson: {
        name: parsed.data.name,
        email: parsed.data.email,
        role: parsed.data.role,
        isActive: true,
      },
    });

    return true;
  });

  if (!result) {
    return { error: "Email tersebut sudah digunakan." };
  }

  revalidatePath("/users");
  return { success: "Akun berhasil dibuat." };
}

export async function updateUser(
  _previousState: UserActionState,
  formData: FormData,
): Promise<UserActionState> {
  const actor = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  const parsed = userUpdateSchema.safeParse({
    userId: formData.get("userId"),
    role: formData.get("role"),
    isActive: formData.get("isActive"),
  });

  if (!parsed.success) {
    return { error: "Data perubahan akun tidak valid." };
  }
  if (isSuperAdmin(parsed.data.role) && !isSuperAdmin(actor.role)) {
    return { error: "Hanya SUPER_ADMIN yang dapat menetapkan role tersebut." };
  }

  const result = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended('user-administration', 0))`,
    );
    const [target] = await tx
      .select()
      .from(users)
      .where(eq(users.id, parsed.data.userId))
      .for("update")
      .limit(1);

    if (!target) {
      return { error: "Akun tidak ditemukan." } as const;
    }
    if (
      !isSuperAdmin(actor.role) &&
      (isSuperAdmin(target.role) || isSuperAdmin(parsed.data.role))
    ) {
      return { error: "Anda tidak dapat mengubah akun SUPER_ADMIN." } as const;
    }

    if (
      isSuperAdmin(target.role) &&
      target.isActive &&
      (!parsed.data.isActive || !isSuperAdmin(parsed.data.role))
    ) {
      const [activeSuperAdmins] = await tx
        .select({ total: count() })
        .from(users)
        .where(and(eq(users.role, "SUPER_ADMIN"), eq(users.isActive, true)));

      if (activeSuperAdmins.total <= 1) {
        return {
          error:
            "SUPER_ADMIN aktif terakhir tidak dapat dinonaktifkan atau diturunkan rolenya.",
        } as const;
      }
    }

    await tx
      .update(users)
      .set({
        role: parsed.data.role,
        isActive: parsed.data.isActive,
        updatedAt: new Date(),
      })
      .where(eq(users.id, target.id));
    await tx.insert(auditLogs).values({
      actorId: actor.id,
      action: "USER_UPDATED",
      entityType: "user",
      entityId: target.id,
      beforeJson: {
        role: target.role,
        isActive: target.isActive,
      },
      afterJson: {
        role: parsed.data.role,
        isActive: parsed.data.isActive,
      },
    });

    return { success: "Akun berhasil diperbarui." } as const;
  });

  if (result.error) {
    return { error: result.error };
  }

  revalidatePath("/users");
  return { success: result.success };
}

export async function resetUserPassword(
  _previousState: UserActionState,
  formData: FormData,
): Promise<UserActionState> {
  const actor = await requireRole(["ADMIN", "SUPER_ADMIN"]);
  const userId = z.uuid().safeParse(formData.get("userId"));
  const password = z
    .string()
    .min(12)
    .max(128)
    .safeParse(formData.get("password"));

  if (!userId.success || !password.success) {
    return { error: "Password baru harus berisi 12 sampai 128 karakter." };
  }

  const result = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended('user-administration', 0))`,
    );
    const [target] = await tx
      .select()
      .from(users)
      .where(eq(users.id, userId.data))
      .for("update")
      .limit(1);

    if (!target) {
      return { error: "Akun tidak ditemukan." } as const;
    }
    if (!isSuperAdmin(actor.role) && isSuperAdmin(target.role)) {
      return {
        error: "Anda tidak dapat mengatur ulang password SUPER_ADMIN.",
      } as const;
    }

    const passwordHash = await hashPassword(password.data);
    await tx
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, target.id));
    await tx.insert(auditLogs).values({
      actorId: actor.id,
      action: "USER_PASSWORD_RESET",
      entityType: "user",
      entityId: target.id,
      afterJson: { email: target.email },
    });

    return { success: "Password berhasil diperbarui." } as const;
  });

  if (result.error) {
    return { error: result.error };
  }

  revalidatePath("/users");
  return { success: result.success };
}
