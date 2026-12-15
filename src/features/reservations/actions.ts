"use server";

import { redirect } from "next/navigation";

import { getDb } from "@/db";
import { getRedis } from "@/lib/redis";
import { toResult, type Result } from "@/lib/result";
import { getCurrentUser } from "@/server/session";

import { holdTickets } from "./hold";
import { clearHoldCookie, readHoldCookie, setHoldCookie } from "./hold-cookie";
import { getReservation } from "./queries";
import { releaseReservation } from "./service";

// The ticket form on the event page. Holds the tickets, then sends the buyer to checkout.
export async function reserveAction(_previous: Result<null> | null, formData: FormData): Promise<Result<null>> {
  const user = await getCurrentUser();
  const held = await holdTickets(formData, user?.id ?? null);
  if (!held.ok) return held;
  const { reservationId } = held.data;

  // One hold per browser: starting again gives back the previous one.
  const previous = await readHoldCookie();
  if (previous) {
    try {
      await releaseReservation(getDb(), getRedis(), previous);
    } catch (error) {
      return toResult(error);
    }
  }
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
