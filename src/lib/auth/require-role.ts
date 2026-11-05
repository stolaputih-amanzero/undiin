import { auth } from "@/auth";
import type { UserRole } from "@/db/schema";
import type { Session } from "next-auth";
import { isUserRole } from "./roles";

export async function requireRole(
  allowedRoles: readonly UserRole[],
): Promise<Session["user"]> {
  const session = await auth();

  if (!session?.user?.id || !isUserRole(session.user.role)) {
    throw new Error("UNAUTHENTICATED");
  }

  if (!allowedRoles.includes(session.user.role)) {
    throw new Error("FORBIDDEN");
  }

  return session.user;
}
