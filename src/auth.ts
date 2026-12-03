import { createHash } from "node:crypto";
import { and, count, eq, gt, lt, sql } from "drizzle-orm";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { auditLogs, authLoginAttempts, users } from "@/db/schema";
import { canManageEvents, canOperateDraw, isUserRole } from "@/lib/auth/roles";
import { verifyPassword } from "@/lib/auth/password";
import { db } from "@/lib/db";
import { getEnv } from "@/lib/env";

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(128),
});

const MAX_FAILED_ATTEMPTS_PER_IP_EMAIL = 5;
const MAX_FAILED_ATTEMPTS_PER_IP = 15;
const MAX_FAILED_ATTEMPTS_GLOBAL_EMAIL = 25;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_ATTEMPT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

function extractClientIpHash(request?: Request): string {
  const forwarded = request?.headers?.get("x-forwarded-for");
  const rawIp =
    forwarded?.split(",")[0]?.trim() ||
    request?.headers?.get("x-real-ip")?.trim() ||
    "unknown";
  return createHash("sha256")
    .update(`${rawIp}:${getEnv().AUTH_SECRET}`)
    .digest("hex")
    .slice(0, 32);
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  session: {
    strategy: "jwt",
    maxAge: 60 * 60,
  },
  pages: {
    signIn: "/login",
  },
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(input, request) {
        const parsed = credentialsSchema.safeParse(input);

        if (!parsed.success) {
          return null;
        }

        const { email, password } = parsed.data;
        const ipHash = extractClientIpHash(request);
        const now = new Date();
        const cutoff = new Date(now.getTime() - RATE_LIMIT_WINDOW_MS);
        const shouldPruneOldAttempts = Math.random() < 0.02;
        const retentionCutoff = new Date(
          now.getTime() - LOGIN_ATTEMPT_RETENTION_MS,
        );

        return db.transaction(async (tx) => {
          await tx.execute(
            sql`select pg_advisory_xact_lock(hashtextextended(${`${email}:${ipHash}`}, 0))`,
          );
          if (shouldPruneOldAttempts) {
            await tx
              .delete(authLoginAttempts)
              .where(lt(authLoginAttempts.attemptedAt, retentionCutoff));
          }

          const [[ipEmailFailures], [ipFailures], [globalEmailFailures]] =
            await Promise.all([
              tx
                .select({ total: count() })
                .from(authLoginAttempts)
                .where(
                  and(
                    eq(authLoginAttempts.email, email),
                    eq(authLoginAttempts.ipHash, ipHash),
                    eq(authLoginAttempts.succeeded, false),
                    gt(authLoginAttempts.attemptedAt, cutoff),
                  ),
                ),
              tx
                .select({ total: count() })
                .from(authLoginAttempts)
                .where(
                  and(
                    eq(authLoginAttempts.ipHash, ipHash),
                    eq(authLoginAttempts.succeeded, false),
                    gt(authLoginAttempts.attemptedAt, cutoff),
                  ),
                ),
              tx
                .select({ total: count() })
                .from(authLoginAttempts)
                .where(
                  and(
                    eq(authLoginAttempts.email, email),
                    eq(authLoginAttempts.succeeded, false),
                    gt(authLoginAttempts.attemptedAt, cutoff),
                  ),
                ),
            ]);

          if (
            ipEmailFailures.total >= MAX_FAILED_ATTEMPTS_PER_IP_EMAIL ||
            ipFailures.total >= MAX_FAILED_ATTEMPTS_PER_IP ||
            globalEmailFailures.total >= MAX_FAILED_ATTEMPTS_GLOBAL_EMAIL
          ) {
            return null;
          }

          const [account] = await tx
            .select()
            .from(users)
            .where(sql`lower(${users.email}) = ${email}`)
            .limit(1);
          const passwordValid = await verifyPassword(
            password,
            account?.passwordHash,
          );
          const authenticated = Boolean(
            account?.isActive && account.passwordHash && passwordValid,
          );

          await tx.insert(authLoginAttempts).values({
            email,
            ipHash,
            succeeded: authenticated,
            attemptedAt: now,
          });

          if (!authenticated || !account) {
            return null;
          }

          await tx
            .update(users)
            .set({ lastLoginAt: now })
            .where(eq(users.id, account.id));
          await tx.insert(auditLogs).values({
            actorId: account.id,
            action: "AUTH_LOGIN_SUCCESS",
            entityType: "user",
            entityId: account.id,
            afterJson: { email: account.email },
            createdAt: now,
          });

          return {
            id: account.id,
            name: account.name,
            email: account.email,
            role: account.role,
          };
        });
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
        token.role = user.role;
      } else if (token.sub) {
        const [account] = await db
          .select({
            role: users.role,
            isActive: users.isActive,
          })
          .from(users)
          .where(eq(users.id, token.sub))
          .limit(1);

        if (account?.isActive) {
          token.role = account.role;
        } else {
          delete token.sub;
          delete token.role;
        }
      }

      return token;
    },
    session({ session, token }) {
      if (session.user && token.sub && isUserRole(token.role)) {
        session.user.id = token.sub;
        session.user.role = token.role;
      }

      return session;
    },
    authorized({ auth: session, request }) {
      const { pathname } = request.nextUrl;

      if (
        pathname === "/login" ||
        pathname.startsWith("/api/auth/") ||
        pathname.startsWith("/presentation/")
      ) {
        return true;
      }

      if (!session?.user?.id || !isUserRole(session.user.role)) {
        return false;
      }

      if (pathname.startsWith("/users")) {
        return canManageEvents(session.user.role);
      }

      if (
        pathname === "/events/new" ||
        pathname.endsWith("/settings") ||
        pathname.includes("/settings/")
      ) {
        return canManageEvents(session.user.role);
      }

      if (pathname.startsWith("/operator")) {
        return canOperateDraw(session.user.role);
      }

      return true;
    },
  },
  events: {
    async signOut(message) {
      if (!("token" in message)) {
        return;
      }

      const { token } = message;
      if (
        !token?.sub ||
        !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(token.sub)
      ) {
        return;
      }

      await db.insert(auditLogs).values({
        actorId: token.sub,
        action: "AUTH_LOGOUT",
        entityType: "user",
        entityId: token.sub,
      });
    },
  },
});
