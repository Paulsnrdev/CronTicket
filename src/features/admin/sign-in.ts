"use server";

import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { z } from "zod";

import { getDb } from "@/db";
import { users } from "@/db/schema";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { fail, ok, type Result } from "@/lib/result";
import { getAuth } from "@/server/auth";

const passwordSchema = z.object({ password: z.string().min(1).max(128) });

const WRONG = "Wrong password.";

// /ocean/login: the password of the one admin account named by ADMIN_EMAIL. It's an ordinary
// Better Auth password sign-in underneath, so sessions, the 12-hour limit and the audit log work
// as for any admin. Calls from the server skip Better Auth's own rate limit, hence the one here.
export async function adminSignInAction(raw: unknown): Promise<Result<null>> {
  const email = env().ADMIN_EMAIL;
  if (!email) return fail("NOT_FOUND", "Not found.");
  const input = passwordSchema.safeParse(raw);
  if (!input.success) return fail("VALIDATION_ERROR", "Enter the admin password.");

  // Fails closed: if Redis can't be reached, nobody can try passwords here.
  const allowed = await rateLimit("admin-sign-in", await clientIp(), 5, "1 m").catch((error: unknown) => {
    logger.error("Admin sign-in rate limit unavailable", { error: String(error) });
    return false;
  });
  if (!allowed) return fail("RATE_LIMITED", "Too many attempts. Wait a minute and try again.");

  // Never signs anyone else in, even if ADMIN_EMAIL is changed to a non-admin by mistake.
  const [user] = await getDb().select({ role: users.role }).from(users).where(eq(users.email, email));
  if (user?.role !== "admin") {
    logger.warn("ADMIN_EMAIL isn't an admin account");
    return fail("UNAUTHENTICATED", WRONG);
  }

  try {
    // rememberMe off: the browser forgets the session when it closes.
    await getAuth().api.signInEmail({ body: { email, password: input.data.password, rememberMe: false }, headers: await headers() });
  } catch (error) {
    if (error instanceof APIError) return fail("UNAUTHENTICATED", WRONG);
    throw error;
  }
  return ok(null);
}
