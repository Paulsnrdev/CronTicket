import { and, eq, inArray, lte, ne } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { zonedTimeToUtc } from "@/lib/dates";
import { AppError } from "@/lib/errors";

import type { Promo } from "./schemas";

const { events, promoCodes, ticketTiers } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Codes can be set up for any event that can still sell tickets.
const CLOSED: Record<string, string> = {
  suspended: "This event has been suspended. Contact support to change it.",
  cancelled: "This event was cancelled.",
};

function fieldError(field: string, message: string): never {
  throw new AppError("VALIDATION_ERROR", message, { [field]: [message] });
}

async function ownedEvent(db: Db, organizerId: string, eventId: string) {
  const [event] = await db
    .select({ id: events.id, status: events.status, timezone: events.timezone })
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.organizerId, organizerId)));
  if (!event) throw new AppError("NOT_FOUND", "Event not found.");
  if (CLOSED[event.status]) throw new AppError("CONFLICT", CLOSED[event.status]);
  return event;
}

// The form's answers as columns. Ticket types must be this event's own.
async function toColumns(db: Db, input: Promo, event: { id: string; timezone: string }) {
  if (input.tierIds.length > 0) {
    const found = await db
      .select({ id: ticketTiers.id })
      .from(ticketTiers)
      .where(and(eq(ticketTiers.eventId, event.id), inArray(ticketTiers.id, input.tierIds)));
    if (found.length !== input.tierIds.length) fieldError("tierIds", "Choose ticket types from this event.");
  }
  const startsAt = input.startsDate ? zonedTimeToUtc(input.startsDate, input.startsTime, event.timezone) : null;
  const endsAt = input.endsDate ? zonedTimeToUtc(input.endsDate, input.endsTime, event.timezone) : null;
  if (startsAt && endsAt && endsAt <= startsAt) fieldError("endsTime", "The code must stop working after it starts.");
  return {
    type: input.type,
    value: input.value,
    tierIds: input.tierIds.length > 0 ? input.tierIds : null,
    minQuantity: input.minQuantity,
    maxUses: input.maxUses,
    startsAt,
    endsAt,
  };
}

const TAKEN = "This event already has that code.";

export async function createPromoCode(db: Db, organizerId: string, eventId: string, input: Promo): Promise<void> {
  const event = await ownedEvent(db, organizerId, eventId);
  const values = await toColumns(db, input, event);
  // The unique (event, code) constraint decides, so two quick submits can't both add it.
  const created = await db
    .insert(promoCodes)
    .values({ ...values, eventId: event.id, code: input.code })
    .onConflictDoNothing()
    .returning({ id: promoCodes.id });
  if (created.length === 0) fieldError("code", TAKEN);
}

// Orders keep the discount they were priced with, so a change only affects new checkouts. A code
// buyers have used keeps its name, and its limit can't drop below the uses so far.
export async function updatePromoCode(db: Db, organizerId: string, promoId: string, input: Promo): Promise<void> {
  const [promo] = await db.select().from(promoCodes).where(eq(promoCodes.id, promoId));
  if (!promo) throw new AppError("NOT_FOUND", "Promo code not found.");
  const event = await ownedEvent(db, organizerId, promo.eventId);
  const values = await toColumns(db, input, event);

  if (input.code !== promo.code) {
    if (promo.usedCount > 0) fieldError("code", "Buyers have used this code, so it can't be renamed. Add a new code instead.");
    const [taken] = await db
      .select({ id: promoCodes.id })
      .from(promoCodes)
      .where(and(eq(promoCodes.eventId, event.id), eq(promoCodes.code, input.code), ne(promoCodes.id, promo.id)));
    if (taken) fieldError("code", TAKEN);
  }

  // Both rules are checked again in the write, in case a checkout claimed a use meanwhile.
  const updated = await db
    .update(promoCodes)
    .set({ ...values, code: input.code })
    .where(
      and(
        eq(promoCodes.id, promo.id),
        input.maxUses === null ? undefined : lte(promoCodes.usedCount, input.maxUses),
        input.code === promo.code ? undefined : eq(promoCodes.usedCount, 0),
      ),
    )
    .returning({ id: promoCodes.id });
  if (updated.length === 0) {
    const [now] = await db.select({ usedCount: promoCodes.usedCount }).from(promoCodes).where(eq(promoCodes.id, promo.id));
    if (input.maxUses !== null && now && now.usedCount > input.maxUses) {
      fieldError("maxUses", `It has been used ${now.usedCount.toLocaleString("en-NG")} times, so the limit can't be lower.`);
    }
    throw new AppError("CONFLICT", "This code was used while you were editing. Reload and try again.");
  }
}

// Switching a code off stops new checkouts using it; orders already priced keep their discount.
export async function setPromoCodeActive(db: Db, organizerId: string, promoId: string, active: boolean): Promise<void> {
  const [promo] = await db.select({ eventId: promoCodes.eventId }).from(promoCodes).where(eq(promoCodes.id, promoId));
  if (!promo) throw new AppError("NOT_FOUND", "Promo code not found.");
  await ownedEvent(db, organizerId, promo.eventId);
  await db.update(promoCodes).set({ isActive: active }).where(eq(promoCodes.id, promoId));
}
