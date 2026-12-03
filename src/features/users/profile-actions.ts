"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { auditLogs, users } from "@/db/schema";
import { auth } from "@/auth";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { isUserRole } from "@/lib/auth/roles";
import { db } from "@/lib/db";

export type ChangePasswordState = {
  error?: string;
  success?: string;
};

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: z.string().min(12).max(128),
    confirmPassword: z.string().min(1).max(128),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Konfirmasi password tidak sama.",
  })
  .refine((value) => value.newPassword !== value.currentPassword, {
    path: ["newPassword"],
    message: "Password baru harus berbeda dari password saat ini.",
  });

export async function changeOwnPassword(
  _previousState: ChangePasswordState,
  formData: FormData,
): Promise<ChangePasswordState> {
  const session = await auth();
  if (!session?.user?.id || !isUserRole(session.user.role)) {
    return { error: "Sesi berakhir. Silakan masuk kembali." };
  }

  const parsed = changePasswordSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    if (firstIssue?.path[0] === "newPassword" && firstIssue.code === "too_small") {
      return { error: "Password baru minimal 12 karakter." };
    }
    return {
      error: firstIssue?.message ?? "Data password tidak valid.",
    };
  }

  const [account] = await db
    .select({
      id: users.id,
      email: users.email,
      passwordHash: users.passwordHash,
      isActive: users.isActive,
    })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  if (!account || !account.isActive) {
    return { error: "Akun tidak ditemukan atau tidak aktif." };
  }

  const currentValid = await verifyPassword(
    parsed.data.currentPassword,
    account.passwordHash,
  );
  if (!currentValid) {
    return { error: "Password saat ini tidak benar." };
  }

  const passwordHash = await hashPassword(parsed.data.newPassword);
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, account.id));
    await tx.insert(auditLogs).values({
      actorId: account.id,
      action: "USER_PASSWORD_CHANGED_SELF",
      entityType: "user",
      entityId: account.id,
      afterJson: { email: account.email },
    });
  });

  return { success: "Password berhasil diperbarui." };
}

