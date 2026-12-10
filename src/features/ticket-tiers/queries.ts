import { and, asc, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { utcToZonedInputs } from "@/lib/dates";

import type { TierInput } from "./schemas";

const { events, ticketTiers } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// The ticket types of one of the organizer's events, in the order buyers see them.
export async function listEventTiers(db: Db, organizerId: string, eventId: string) {
  return db
    .select({
      id: ticketTiers.id,
      name: ticketTiers.name,
      description: ticketTiers.description,
      priceMinor: ticketTiers.priceMinor,
      quantity: ticketTiers.quantity,
      soldCount: ticketTiers.soldCount,
      ticketsPerUnit: ticketTiers.ticketsPerUnit,
      minPerOrder: ticketTiers.minPerOrder,
      maxPerOrder: ticketTiers.maxPerOrder,
      salesStartAt: ticketTiers.salesStartAt,
      salesEndAt: ticketTiers.salesEndAt,
      visibility: ticketTiers.visibility,
    })
    .from(ticketTiers)
    .innerJoin(events, eq(events.id, ticketTiers.eventId))
    .where(and(eq(ticketTiers.eventId, eventId), eq(events.organizerId, organizerId)))
    .orderBy(asc(ticketTiers.sortOrder), asc(ticketTiers.priceMinor));
}

// One of the organizer's tiers with its event's clock, for the edit form.
export async function getOrganizerTier(db: Db, organizerId: string, tierId: string) {
  const [row] = await db
    .select({ tier: ticketTiers, event: { id: events.id, title: events.title, timezone: events.timezone, status: events.status } })
    .from(ticketTiers)
    .innerJoin(events, eq(events.id, ticketTiers.eventId))
    .where(and(eq(ticketTiers.id, tierId), eq(events.organizerId, organizerId)));
  return row ?? null;
}

type TierRow = typeof ticketTiers.$inferSelect;

export function toTierInput(tier: TierRow, timezone: string): TierInput {
  const start = tier.salesStartAt ? utcToZonedInputs(tier.salesStartAt, timezone) : { date: "", time: "" };
  const end = tier.salesEndAt ? utcToZonedInputs(tier.salesEndAt, timezone) : { date: "", time: "" };
  return {
    name: tier.name,
    description: tier.description ?? "",
    price: String(tier.priceMinor / 100),
    quantity: String(tier.quantity),
    ticketsPerUnit: String(tier.ticketsPerUnit),
    minPerOrder: String(tier.minPerOrder),
    maxPerOrder: String(tier.maxPerOrder),
    salesStartDate: start.date,
    salesStartTime: start.time,
    salesEndDate: end.date,
    salesEndTime: end.time,
    visibility: tier.visibility,
    // Never sent back to the browser: blank keeps the current code.
    presaleCode: "",
    isTransferable: tier.isTransferable,
  };
}

export const NEW_TIER_DEFAULTS: TierInput = {
  name: "",
  description: "",
  price: "",
  quantity: "",
  ticketsPerUnit: "1",
  minPerOrder: "1",
  maxPerOrder: "10",
  salesStartDate: "",
  salesStartTime: "",
  salesEndDate: "",
  salesEndTime: "",
  visibility: "public",
  presaleCode: "",
  isTransferable: true,
};
