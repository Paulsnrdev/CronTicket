import "server-only";

import { getDb } from "@/db";
import { enqueueJob } from "@/lib/jobs";
import { logger } from "@/lib/logger";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { getRedis } from "@/lib/redis";
import { fail, ok, toResult, type Result } from "@/lib/result";

import { readReserveForm } from "./schemas";
import { HOLD_MS, reserveTickets } from "./service";

// The ticket form's work, shared by the event page and the embed: validates, rate-limits, holds
// the tickets and schedules the hold's release.
export async function holdTickets(formData: FormData, userId: string | null): Promise<Result<{ reservationId: string }>> {
  const parsed = readReserveForm(formData);
  if (!parsed.success) return fail("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Choose at least one ticket.");

  // Per IP, and per IP and event, so one visitor can't hold an event's stock or guess presale codes.
  const ip = await clientIp();
  const allowed =
    (await rateLimit("reserve-ip", ip, 20, "10 m")) &&
    (await rateLimit("reserve-event", `${ip}:${parsed.data.eventId}`, 6, "1 m"));
  if (!allowed) return fail("RATE_LIMITED", "Too many attempts. Wait a minute and try again.");

  let reservationId: string;
  try {
    reservationId = (await reserveTickets(getDb(), getRedis(), { ...parsed.data, userId }, new Date())).id;
  } catch (error) {
    return toResult(error);
  }

  // Expires the hold on time (a little after, so clock differences can't make it early), checking
  // with Paystack first. If queuing fails the hold still ends: its stock is swept by the next
  // reservation.
  await enqueueJob("release-reservation", { reservationId }, HOLD_MS / 1000 + 30).catch((error: unknown) =>
    logger.error("Couldn't schedule a hold's release", { reservationId, error: String(error) }),
  );
  return ok({ reservationId });
}
