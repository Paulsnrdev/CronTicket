import type { Redis } from "@upstash/redis";
import { eq, inArray } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import type { ReservationItem } from "@/db/schema/orders";
import { logger } from "@/lib/logger";

import { availableUnits } from "./inventory";

const { bookingReservations, events, ticketTiers } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// A reservation with what the checkout page shows. The caller has already checked that this
// browser owns it (the hold cookie).
export async function getReservation(db: Db, id: string) {
  const [row] = await db
    .select({
      id: bookingReservations.id,
      status: bookingReservations.status,
      expiresAt: bookingReservations.expiresAt,
      items: bookingReservations.items,
      eventId: events.id,
      eventSlug: events.slug,
      eventTitle: events.title,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      timezone: events.timezone,
      format: events.format,
      venueName: events.venueName,
      city: events.city,
      currency: events.currency,
      feeBearer: events.feeBearer,
      refundPolicy: events.refundPolicy,
      minAge: events.minAge,
    })
    .from(bookingReservations)
    .innerJoin(events, eq(events.id, bookingReservations.eventId))
    .where(eq(bookingReservations.id, id));
  if (!row) return null;
  return { ...row, lines: await reservationLines(db, row.items) };
}

export type HeldReservation = NonNullable<Awaited<ReturnType<typeof getReservation>>>;

// The held items with each tier's current name and price: what checkout shows and charges.
export async function reservationLines(db: Db, items: ReservationItem[]) {
  const tiers = await db
    .select({
      id: ticketTiers.id,
      name: ticketTiers.name,
      priceMinor: ticketTiers.priceMinor,
      ticketsPerUnit: ticketTiers.ticketsPerUnit,
    })
    .from(ticketTiers)
    .where(inArray(ticketTiers.id, items.map((item) => item.tierId)));

  return items.flatMap((item) => {
    const tier = tiers.find((t) => t.id === item.tierId);
    if (!tier) return [];
    const { id: tierId, name, priceMinor: unitPriceMinor, ticketsPerUnit } = tier;
    return [{ tierId, name, unitPriceMinor, ticketsPerUnit, quantity: item.quantity }];
  });
}

export type ReservationLine = Awaited<ReturnType<typeof reservationLines>>[number];

// Live units left per tier for the ticket picker. Tiers nobody has reserved yet have no Redis
// counter, and if Redis is down the page still renders: both fall back to Postgres counts
// (which ignore current holds), and reserving re-checks properly.
export async function liveAvailability(
  redis: Redis,
  eventId: string,
  tiers: { id: string; quantity: number; soldCount: number }[],
  now: Date,
): Promise<Map<string, number>> {
  const live = await availableUnits(
    redis,
    eventId,
    tiers.map((t) => t.id),
    now,
  ).catch((error: unknown) => {
    logger.error("Live availability lookup failed", { error: String(error) });
    return new Map<string, number>();
  });
  return new Map(tiers.map((t) => [t.id, live.get(t.id) ?? t.quantity - t.soldCount]));
}
