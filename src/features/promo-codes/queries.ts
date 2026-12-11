import { and, asc, eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { utcToZonedInputs } from "@/lib/dates";

import type { PromoInput } from "./schemas";

const { events, orders, promoCodes } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// An event's promo codes with what they've given away on paid orders. `usedCount` also counts
// checkouts in progress, which give the use back if they're abandoned.
export async function listEventPromoCodes(db: Db, organizerId: string, eventId: string) {
  return db
    .select({
      id: promoCodes.id,
      code: promoCodes.code,
      type: promoCodes.type,
      value: promoCodes.value,
      tierIds: promoCodes.tierIds,
      minQuantity: promoCodes.minQuantity,
      maxUses: promoCodes.maxUses,
      usedCount: promoCodes.usedCount,
      startsAt: promoCodes.startsAt,
      endsAt: promoCodes.endsAt,
      isActive: promoCodes.isActive,
      paidOrders: sql<number>`count(${orders.id})::int`,
      discountMinor: sql<number>`coalesce(sum(${orders.discountMinor}), 0)::int`,
    })
    .from(promoCodes)
    .innerJoin(events, eq(events.id, promoCodes.eventId))
    .leftJoin(orders, and(eq(orders.promoCodeId, promoCodes.id), eq(orders.status, "paid")))
    .where(and(eq(promoCodes.eventId, eventId), eq(events.organizerId, organizerId)))
    .groupBy(promoCodes.id)
    .orderBy(asc(promoCodes.createdAt));
}

// One of the organizer's codes with its event's clock, for the edit form.
export async function getOrganizerPromoCode(db: Db, organizerId: string, promoId: string) {
  const [row] = await db
    .select({ promo: promoCodes, event: { id: events.id, title: events.title, timezone: events.timezone } })
    .from(promoCodes)
    .innerJoin(events, eq(events.id, promoCodes.eventId))
    .where(and(eq(promoCodes.id, promoId), eq(events.organizerId, organizerId)));
  return row ?? null;
}

type PromoRow = typeof promoCodes.$inferSelect;

export function toPromoInput(promo: PromoRow, timezone: string): PromoInput {
  const starts = promo.startsAt ? utcToZonedInputs(promo.startsAt, timezone) : { date: "", time: "" };
  const ends = promo.endsAt ? utcToZonedInputs(promo.endsAt, timezone) : { date: "", time: "" };
  return {
    code: promo.code,
    type: promo.type,
    value: String(promo.type === "percent" ? promo.value : promo.value / 100),
    tierIds: promo.tierIds ?? [],
    minQuantity: String(promo.minQuantity),
    maxUses: promo.maxUses === null ? "" : String(promo.maxUses),
    startsDate: starts.date,
    startsTime: starts.time,
    endsDate: ends.date,
    endsTime: ends.time,
  };
}

export const NEW_PROMO_DEFAULTS: PromoInput = {
  code: "",
  type: "percent",
  value: "",
  tierIds: [],
  minQuantity: "1",
  maxUses: "",
  startsDate: "",
  startsTime: "",
  endsDate: "",
  endsTime: "",
};
