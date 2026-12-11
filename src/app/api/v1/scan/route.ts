import { getDb } from "@/db";
import { checkIn, scannableEvent } from "@/features/scanner/check-in";
import { scanSchema } from "@/features/scanner/schemas";
import { jsonOk, withErrorHandling } from "@/lib/api-response";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { getCurrentUser } from "@/server/session";

// Validates a ticket and checks it in. Cookie-authenticated, so it only takes JSON from our own
// origin: a cross-site form can't send application/json, and a cross-site fetch is refused here.
export const POST = withErrorHandling(async (request, _context: RouteContext<"/api/v1/scan">, requestId) => {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== new URL(request.url).host) throw new AppError("FORBIDDEN", "Cross-site requests aren't allowed.");
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new AppError("VALIDATION_ERROR", "Send the scan as JSON.");

  const user = await getCurrentUser();
  if (!user) throw new AppError("UNAUTHENTICATED", "Sign in to scan tickets.");
  const body = scanSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) throw new AppError("VALIDATION_ERROR", "Scan the ticket again or type its code.");
  // About one scan a second per device, which a busy gate won't reach, but code guessing would.
  if (!(await rateLimit("scan", user.id, 90, "1 m"))) throw new AppError("RATE_LIMITED", "Too many scans. Wait a moment and try again.");

  const db = getDb();
  const event = await scannableEvent(db, user, body.data.eventId);
  if (!event) throw new AppError("NOT_FOUND", "Event not found.");
  const input = body.data.method === "qr" ? { method: "qr" as const, token: body.data.token } : { method: "manual" as const, code: body.data.code };
  return jsonOk(await checkIn(db, env().TICKET_SIGNING_SECRET, user, event.id, input, new Date()), requestId);
});
