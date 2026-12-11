import { createHash, timingSafeEqual } from "node:crypto";

import { getDb } from "@/db";
import { saveDailyViews } from "@/features/analytics/views";
import { retainedDays, viewsOnDay } from "@/features/discovery/views";
import { jsonOk, withErrorHandling } from "@/lib/api-response";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";

const digest = (text: string) => createHash("sha256").update(text).digest();

// Vercel Cron (vercel.json) calls these with "Authorization: Bearer <CRON_SECRET>". Anything else,
// including every call while CRON_SECRET is unset, gets a 404.
export const GET = withErrorHandling(async (request, { params }: RouteContext<"/api/cron/[task]">, requestId) => {
  const secret = env().CRON_SECRET;
  const sent = request.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(sent), digest(`Bearer ${secret}`))) throw new AppError("NOT_FOUND", "Not found.");

  const { task } = await params;
  if (task !== "flush-views") throw new AppError("NOT_FOUND", "Not found.");

  // Every day still in Redis, not just yesterday, so a missed night is caught up.
  const db = getDb();
  let saved = 0;
  for (const day of retainedDays(new Date())) saved += await saveDailyViews(db, day, await viewsOnDay(day));
  return jsonOk({ saved }, requestId);
});
