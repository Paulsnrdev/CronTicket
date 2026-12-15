import "server-only";

import type { Redis } from "@upstash/redis";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { admin } from "better-auth/plugins";
import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/admin/access";
import { eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { accountDeletionBlocker } from "@/features/account/deletion";
import { attachGuestPurchases } from "@/features/tickets/claim";
import { sendEmail } from "@/lib/email";
import {
  existingAccountMessage,
  resetPasswordMessage,
  verifyEmailMessage,
  type EmailMessage,
} from "@/lib/email/templates";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { getRedis } from "@/lib/redis";

// Roles live on users.role. Only admins get admin-plugin powers, and impersonation is
// deliberately left out until it can be audited (handbook 17).
const ac = createAccessControl(defaultStatements);
export const roles = {
  attendee: ac.newRole({ user: [], session: [] }),
  organizer: ac.newRole({ user: [], session: [] }),
  admin: ac.newRole({
    user: ["list", "get", "set-role", "ban", "update"],
    session: ["list", "revoke"],
  }),
};

// Fixed-window counter in Redis: one atomic transaction per request, shared by every instance.
function redisRateLimitStorage(redis: Redis) {
  return {
    async consume(key: string, rule: { window: number; max: number }) {
      const redisKey = `ct:auth-rl:${key}`;
      const [count, , ttl] = await redis
        .multi()
        .incr(redisKey)
        .expire(redisKey, rule.window, "NX")
        .ttl(redisKey)
        .exec<[number, number, number]>();
      return count <= rule.max
        ? { allowed: true, retryAfter: null }
        : { allowed: false, retryAfter: Math.max(ttl, 1) };
    },
  };
}

// An admin session ends this long after sign-in, however active it is.
export const ADMIN_SESSION_SECONDS = 12 * 60 * 60;

type AuthDeps = {
  db: PgDatabase<PgQueryResultHKT, typeof schema>;
  baseURL: string;
  secret: string;
  sendEmail: (message: EmailMessage) => Promise<void>;
  google?: { clientId: string; clientSecret: string };
  redis?: Redis;
  // Off in tests, which call the API outside a Next.js request.
  nextJs?: boolean;
};

export function createAuth(deps: AuthDeps) {
  // Never blocks a sign-in: the purchases attach on the next one instead.
  const attachPurchases = (userId: string) =>
    attachGuestPurchases(deps.db, userId).catch((error: unknown) =>
      logger.error("Couldn't attach guest purchases to an account", { userId, error: String(error) }),
    );

  const isAdmin = async (userId: string) => {
    const [user] = await deps.db.select({ role: schema.users.role }).from(schema.users).where(eq(schema.users.id, userId));
    return user?.role === "admin";
  };

  const options = {
    appName: "CronTicket",
    baseURL: deps.baseURL,
    secret: deps.secret,
    database: drizzleAdapter(deps.db, { provider: "pg", schema, usePlural: true }),
    advanced: { database: { generateId: "uuid" } },
    // Buyers delete their own account from settings, confirming with their password (a Google-only
    // account needs a sign-in from the last day instead). Orders, payments and tickets stay for the
    // records, no longer linked to the account; accountDeletionBlocker says who must ask support.
    user: {
      deleteUser: {
        enabled: true,
        beforeDelete: async (user) => {
          const reason = await accountDeletionBlocker(deps.db, user.id, new Date());
          if (reason) throw new APIError("BAD_REQUEST", { message: reason });
        },
        afterDelete: async (user) => {
          await deps.db.insert(schema.auditLogs).values({ action: "user.deleted", targetType: "user", targetId: user.id });
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      // No session until the email is confirmed (the link signs the user in). This also lets
      // sign-up answer the same way for new and existing emails, so it can't be used to probe accounts.
      autoSignIn: false,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 30 * 60,
      // Admins can't reset by email: whoever got into their inbox would get the admin account.
      // The answer looks the same either way, so this doesn't reveal who is an admin.
      sendResetPassword: async ({ user, url }) => {
        if (await isAdmin(user.id)) {
          logger.warn("Password reset not sent: admin accounts can't reset by email", { userId: user.id });
          return;
        }
        await deps.sendEmail(resetPasswordMessage(user.email, user.name, url));
      },
      onExistingUserSignUp: ({ user }) =>
        deps.sendEmail(existingAccountMessage(user.email, user.name, `${deps.baseURL}/login`)),
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: 24 * 60 * 60,
      sendVerificationEmail: ({ user, url }) =>
        deps.sendEmail(verifyEmailMessage(user.email, user.name, url)),
      afterEmailVerification: (user) => attachPurchases(user.id),
    },
    // Tickets bought as a guest join the account on its next sign-in (or verification) with that
    // verified email.
    databaseHooks: {
      session: {
        create: {
          // Admins sign in with their password only: Google or an emailed link would let someone
          // in without it. Their sessions end 12 hours after sign-in.
          before: async (session, context) => {
            if (!(await isAdmin(session.userId))) return;
            if (context?.path !== "/sign-in/email") {
              throw new APIError("FORBIDDEN", { message: "Admin accounts sign in with their password." });
            }
            return { data: { ...session, expiresAt: new Date(Date.now() + ADMIN_SESSION_SECONDS * 1000) } };
          },
          after: (session) => attachPurchases(session.userId),
        },
        update: {
          // Refreshing a session pushes its expiry forward; an admin's never goes past 12 hours
          // from sign-in, so a stolen cookie stops working too.
          before: async (update, context) => {
            const current = context?.context.session?.session;
            if (!update.expiresAt || !current || !(await isAdmin(current.userId))) return;
            const cap = new Date(current.createdAt.getTime() + ADMIN_SESSION_SECONDS * 1000);
            if (update.expiresAt > cap) return { data: { ...update, expiresAt: cap } };
          },
        },
      },
    },
    socialProviders: deps.google ? { google: deps.google } : {},
    account: { accountLinking: { enabled: true, trustedProviders: ["google"] } },
    rateLimit: {
      enabled: Boolean(deps.redis),
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 5 },
        "/request-password-reset": { window: 300, max: 3 },
        "/send-verification-email": { window: 300, max: 3 },
        // Checks the current password, so it's a guessing target for anyone holding a session.
        "/change-password": { window: 60, max: 5 },
        // Also checks the password.
        "/delete-user": { window: 60, max: 5 },
      },
      customStorage: deps.redis ? redisRateLimitStorage(deps.redis) : undefined,
    },
    plugins: [
      admin({ ac, roles, defaultRole: "attendee", adminRoles: ["admin"] }),
      // Must stay last: lets server actions set auth cookies.
      ...(deps.nextJs === false ? [] : [nextCookies()]),
    ],
  } satisfies BetterAuthOptions;

  return betterAuth(options);
}

export type Auth = ReturnType<typeof createAuth>;

export function googleSignInEnabled(): boolean {
  const config = env();
  return Boolean(config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET);
}

let instance: Auth | undefined;

export function getAuth(): Auth {
  if (instance) return instance;
  const config = env();
  instance = createAuth({
    db: getDb(),
    baseURL: config.NEXT_PUBLIC_APP_URL,
    secret: config.BETTER_AUTH_SECRET,
    sendEmail,
    google:
      config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET
        ? { clientId: config.GOOGLE_CLIENT_ID, clientSecret: config.GOOGLE_CLIENT_SECRET }
        : undefined,
    redis: getRedis(),
  });
  return instance;
}
