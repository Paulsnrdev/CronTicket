import { randomUUID } from "node:crypto";

import type { Redis } from "@upstash/redis";
import { and, eq, gt, inArray, notExists } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";

import { releaseHold, reserveHold, type ReserveResult } from "./inventory";
import { presaleCodeMatches } from "./presale";
import { selectionError, type SelectableTier } from "./rules";
import type { ReserveInput } from "./schemas";

const { bookingReservations, events, orders, ticketTiers } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// The buyer is shown 10 minutes; the hold lasts 12, so a payment that completes as the timer
// runs out still finds its tickets (docs/architecture.md §7).
export const HOLD_MS = 12 * 60_000;
export const HOLD_GRACE_MS = 2 * 60_000;

// Fail closed: without Redis we can't know what's held, so nothing new is reserved.
async function inventory<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    logger.error("Inventory call to Redis failed", { error: String(error) });
    throw new AppError("UNAVAILABLE", "Ticket sales are briefly unavailable. Please try again in a minute.");
  }
}

async function checkPresale(tiers: SelectableTier[], hashes: Map<string, string | null>, code: string | undefined) {
  for (const tier of tiers.filter((t) => t.visibility === "presale")) {
    if (!code) throw new AppError("VALIDATION_ERROR", `Enter the presale code to buy ${tier.name}.`);
    const hash = hashes.get(tier.id);
    if (!hash || !(await presaleCodeMatches(code, hash))) {
      throw new AppError("VALIDATION_ERROR", `That presale code doesn't unlock ${tier.name}.`);
    }
  }
}

// What Postgres says is left per tier: only used to create a Redis counter that doesn't exist yet.
async function unitsFromPostgres(db: Db, eventId: string, tiers: SelectableTier[], now: Date) {
  const active = await db
    .select({ items: bookingReservations.items })
    .from(bookingReservations)
    .where(
      and(
        eq(bookingReservations.eventId, eventId),
        eq(bookingReservations.status, "active"),
        gt(bookingReservations.expiresAt, now),
      ),
    );
  const held = new Map<string, number>();
  for (const { items } of active) {
    for (const item of items) held.set(item.tierId, (held.get(item.tierId) ?? 0) + item.quantity);
  }
  return new Map(tiers.map((t) => [t.id, t.quantity - t.soldCount - (held.get(t.id) ?? 0)]));
}

export async function reserveTickets(
  db: Db,
  redis: Redis,
  input: ReserveInput & { userId: string | null },
  now: Date,
): Promise<{ id: string; expiresAt: Date }> {
  const [event] = await db
    .select({ id: events.id, status: events.status, endsAt: events.endsAt })
    .from(events)
    .where(eq(events.id, input.eventId));
  if (!event) throw new AppError("NOT_FOUND", "Event not found.");

  const rows = await db
    .select({
      id: ticketTiers.id,
      name: ticketTiers.name,
      visibility: ticketTiers.visibility,
      quantity: ticketTiers.quantity,
      soldCount: ticketTiers.soldCount,
      minPerOrder: ticketTiers.minPerOrder,
      maxPerOrder: ticketTiers.maxPerOrder,
      salesStartAt: ticketTiers.salesStartAt,
      salesEndAt: ticketTiers.salesEndAt,
      presalePasswordHash: ticketTiers.presalePasswordHash,
    })
    .from(ticketTiers)
    .where(and(eq(ticketTiers.eventId, event.id), inArray(ticketTiers.id, input.items.map((i) => i.tierId))));

  const error = selectionError(event, rows, input.items, now);
  if (error) throw new AppError("VALIDATION_ERROR", error);
  await checkPresale(rows, new Map(rows.map((t) => [t.id, t.presalePasswordHash])), input.presaleCode);

  const hold = { eventId: event.id, id: randomUUID(), items: input.items, expiresAt: new Date(now.getTime() + HOLD_MS) };
  let result: ReserveResult = await inventory(() => reserveHold(redis, hold, now));
  if (result.status === "uninitialized") {
    const initial = await unitsFromPostgres(db, event.id, rows, now);
    result = await inventory(() => reserveHold(redis, { ...hold, initial }, now));
  }
  if (result.status !== "ok") {
    const name = rows.find((t) => t.id === result.tierId)?.name ?? "these tickets";
    throw new AppError("CONFLICT", `There aren't enough ${name} left. Try a smaller quantity.`);
  }

  try {
    await db.insert(bookingReservations).values({
      id: hold.id,
      eventId: event.id,
      userId: input.userId,
      items: input.items,
      expiresAt: hold.expiresAt,
    });
  } catch (insertError) {
    await releaseHold(redis, event.id, hold.id).catch((releaseError: unknown) =>
      logger.error("Couldn't return a hold after its reservation failed", { error: String(releaseError) }),
    );
    throw insertError;
  }
  return { id: hold.id, expiresAt: hold.expiresAt };
}

// Gives the tickets back early. A reservation with a payment in progress is left alone: its order
// owns the hold until the payment settles or the hold expires.
export async function releaseReservation(db: Db, redis: Redis, id: string): Promise<boolean> {
  const [released] = await db
    .update(bookingReservations)
    .set({ status: "released" })
    .where(
      and(
        eq(bookingReservations.id, id),
        eq(bookingReservations.status, "active"),
        notExists(
          db
            .select({ id: orders.id })
            .from(orders)
            .where(and(eq(orders.reservationId, bookingReservations.id), eq(orders.status, "pending"))),
        ),
      ),
    )
    .returning({ eventId: bookingReservations.eventId });
  if (!released) return false;

  // Postgres already says released; if Redis fails here the hold still expires on its own.
  await releaseHold(redis, released.eventId, id).catch((error: unknown) =>
    logger.error("Couldn't return a released hold to Redis", { error: String(error) }),
  );
  return true;
}
