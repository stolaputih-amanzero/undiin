import { redirect } from "next/navigation";
import { auth } from "@/auth";
import type { UserRole } from "@/db/schema";
import type { Session } from "next-auth";
import { isUserRole } from "./roles";

/**
 * Strict role guard for Server Actions and Route Handlers (throws Error).
 */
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

/**
 * Graceful role guard for Server Component Pages (redirects cleanly instead of 500 error).
 */
export async function requirePageRole(
  allowedRoles: readonly UserRole[],
): Promise<Session["user"]> {
  const session = await auth();

  if (!session?.user?.id || !isUserRole(session.user.role)) {
    redirect("/login");
  }

  if (!allowedRoles.includes(session.user.role)) {
    redirect("/dashboard");
  }

  return session.user;
}
