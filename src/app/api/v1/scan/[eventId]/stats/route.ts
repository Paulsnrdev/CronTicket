import { z } from "zod";

import { getDb } from "@/db";
import { checkInStats, scannableEvent } from "@/features/scanner/check-in";
import { jsonOk, withErrorHandling } from "@/lib/api-response";
import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { getCurrentUser } from "@/server/session";

// The scanner's "checked in / total" counter, polled while the page is open.
export const GET = withErrorHandling(async (_request, { params }: RouteContext<"/api/v1/scan/[eventId]/stats">, requestId) => {
  const user = await getCurrentUser();
  if (!user) throw new AppError("UNAUTHENTICATED", "Sign in to scan tickets.");
  const id = z.uuid().safeParse((await params).eventId);
  if (!id.success) throw new AppError("NOT_FOUND", "Event not found.");
  if (!(await rateLimit("scan-stats", user.id, 60, "1 m"))) throw new AppError("RATE_LIMITED", "Too many requests.");

  const db = getDb();
  const event = await scannableEvent(db, user, id.data);
  if (!event) throw new AppError("NOT_FOUND", "Event not found.");
  return jsonOk(await checkInStats(db, event.id), requestId);
});
