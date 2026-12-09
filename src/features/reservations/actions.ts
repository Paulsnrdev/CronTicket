"use server";

import { redirect } from "next/navigation";

import { getDb } from "@/db";
import { enqueueJob } from "@/lib/jobs";
import { logger } from "@/lib/logger";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { getRedis } from "@/lib/redis";
import { fail, toResult, type Result } from "@/lib/result";
import { getCurrentUser } from "@/server/session";

import { clearHoldCookie, readHoldCookie, setHoldCookie } from "./hold-cookie";
import { getReservation } from "./queries";
import { readReserveForm } from "./schemas";
import { HOLD_MS, releaseReservation, reserveTickets } from "./service";

// The ticket form on the event page. Holds the tickets, then sends the buyer to checkout.
export async function reserveAction(_previous: Result<null> | null, formData: FormData): Promise<Result<null>> {
  const parsed = readReserveForm(formData);
  if (!parsed.success) return fail("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Choose at least one ticket.");

  // Per IP, and per IP and event, so one visitor can't hold an event's stock or guess presale codes.
  const ip = await clientIp();
  const allowed =
    (await rateLimit("reserve-ip", ip, 20, "10 m")) &&
    (await rateLimit("reserve-event", `${ip}:${parsed.data.eventId}`, 6, "1 m"));
  if (!allowed) return fail("RATE_LIMITED", "Too many attempts. Wait a minute and try again.");

  const db = getDb();
  const redis = getRedis();
  const user = await getCurrentUser();
  let reservationId: string;
  try {
    const reservation = await reserveTickets(db, redis, { ...parsed.data, userId: user?.id ?? null }, new Date());
    reservationId = reservation.id;
    // One hold per browser: starting again gives back the previous one.
    const previous = await readHoldCookie();
    if (previous) await releaseReservation(db, redis, previous);
  } catch (error) {
    return toResult(error);
  }

  // Expires the hold on time (a little after, so clock differences can't make it early), checking
  // with Paystack first. If queuing fails the hold still ends: its stock is swept by the next
  // reservation.
  await enqueueJob("release-reservation", { reservationId }, HOLD_MS / 1000 + 30).catch((error: unknown) =>
    logger.error("Couldn't schedule a hold's release", { reservationId, error: String(error) }),
  );
  await setHoldCookie(reservationId);
  redirect(`/checkout/${reservationId}`);
}

export async function releaseAction(reservationId: string): Promise<void> {
  const owned = await readHoldCookie();
  if (owned !== reservationId) redirect("/events");

  const db = getDb();
  const reservation = await getReservation(db, reservationId);
  await releaseReservation(db, getRedis(), reservationId);
  await clearHoldCookie();
  redirect(reservation ? `/events/${reservation.eventSlug}` : "/events");
}
