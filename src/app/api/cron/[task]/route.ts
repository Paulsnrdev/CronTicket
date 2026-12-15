import { createHash, timingSafeEqual } from "node:crypto";

import { getDb, type Db } from "@/db";
import { saveDailyViews } from "@/features/analytics/views";
import { retainedDays, viewsOnDay } from "@/features/discovery/views";
import { resendUnsentConfirmations } from "@/features/orders/confirmation";
import { sendEventReminders } from "@/features/orders/reminders";
import { confirmationDeps } from "@/features/payments/deps";
import { reconcileInventory } from "@/features/reservations/reconcile";
import { getSettlementDays, releaseSettlements } from "@/features/wallet/settlement";
import { jsonOk, withErrorHandling } from "@/lib/api-response";
import { sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { getRedis } from "@/lib/redis";

const digest = (text: string) => createHash("sha256").update(text).digest();

// Each runs once a day (vercel.json); each is safe to run twice.
const TASKS: Record<string, (db: Db, now: Date) => Promise<unknown>> = {
  "release-settlements": async (db, now) => ({ released: await releaseSettlements(db, now, await getSettlementDays(db)) }),
  // Every day still in Redis, not just yesterday, so a missed night is caught up.
  "flush-views": async (db, now) => {
    let saved = 0;
    for (const day of retainedDays(now)) saved += await saveDailyViews(db, day, await viewsOnDay(day));
    return { saved };
  },
  "reconcile-inventory": (db, now) => reconcileInventory(db, getRedis(), now),
  "resend-confirmations": async (db, now) => ({ retried: await resendUnsentConfirmations(db, confirmationDeps(), now) }),
  "event-reminders": async (db, now) => {
    const { NEXT_PUBLIC_APP_URL, BETTER_AUTH_SECRET } = env();
    return { sent: await sendEventReminders(db, { send: sendEmail, appUrl: NEXT_PUBLIC_APP_URL, orderSecret: BETTER_AUTH_SECRET }, now) };
  },
};

// Vercel Cron calls these with "Authorization: Bearer <CRON_SECRET>". Anything else, including
// every call while CRON_SECRET is unset, gets a 404.
export const GET = withErrorHandling(async (request, { params }: RouteContext<"/api/cron/[task]">, requestId) => {
  const secret = env().CRON_SECRET;
  const sent = request.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(sent), digest(`Bearer ${secret}`))) throw new AppError("NOT_FOUND", "Not found.");

  const task = TASKS[(await params).task];
  if (!task) throw new AppError("NOT_FOUND", "Not found.");
  return jsonOk(await task(getDb(), new Date()), requestId);
});
