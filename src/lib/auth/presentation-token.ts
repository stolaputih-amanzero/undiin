import { randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { auth } from "@/auth";
import { events } from "@/db/schema";
import { db } from "@/lib/db";
import { isUserRole } from "./roles";

export function generatePresentationToken(): string {
  return randomBytes(20).toString("base64url");
}

export function tokensMatchConstantTime(
  expected: string | null | undefined,
  provided: string | null | undefined,
): boolean {
  if (!expected || !provided) {
    return false;
  }
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.byteLength !== b.byteLength || a.byteLength === 0) {
    return false;
  }
  return timingSafeEqual(a, b);
}

/**
 * Ensures an event has a stored `presentationToken`, lazily generating one
 * if missing on legacy rows.
 */
export async function ensureEventPresentationToken(
  eventId: string,
): Promise<string | null> {
  const [row] = await db
    .select({ id: events.id, presentationToken: events.presentationToken })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);

  if (!row) {
    return null;
  }
  if (row.presentationToken) {
    return row.presentationToken;
  }

  const freshToken = generatePresentationToken();
  await db
    .update(events)
    .set({ presentationToken: freshToken })
    .where(and(eq(events.id, eventId), isNull(events.presentationToken)));

  const [reloaded] = await db
    .select({ presentationToken: events.presentationToken })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);

  return reloaded?.presentationToken ?? freshToken;
}

/**
 * Grants presentation screen access if either:
 * 1. The request has a valid secret `?token=...` matching the event, OR
 * 2. The viewer is an authenticated internal user (Admin / Operator / Auditor / Viewer).
 */
export async function verifyPresentationAccess(
  eventId: string,
  providedToken?: string | null,
): Promise<{
  exists: boolean;
  authorized: boolean;
  canonicalToken: string | null;
}> {
  const canonicalToken = await ensureEventPresentationToken(eventId);
  if (!canonicalToken) {
    return { exists: false, authorized: false, canonicalToken: null };
  }

  if (tokensMatchConstantTime(canonicalToken, providedToken)) {
    return { exists: true, authorized: true, canonicalToken };
  }

  const session = await auth();
  if (session?.user?.id && isUserRole(session.user.role)) {
    return { exists: true, authorized: true, canonicalToken };
  }

  return { exists: true, authorized: false, canonicalToken: null };
}

