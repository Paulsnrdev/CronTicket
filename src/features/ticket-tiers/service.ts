import { and, eq, gt, sql } from "drizzle-orm";
import type { PgDatabase, PgInsertValue, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { LOCKED_MESSAGE } from "@/features/events/service";
import { hashPresaleCode } from "@/features/reservations/presale";
import type { AdjustResult } from "@/features/reservations/inventory";
import { zonedTimeToUtc } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";

import type { Tier } from "./schemas";

const { bookingReservations, events, orderItems, ticketTiers } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Moves a live tier's Redis counter (see reservations/inventory.ts). Passed in so the rules
// can be tested without Redis.
export type StockDeps = { adjust: (eventId: string, tierId: string, delta: number) => Promise<AdjustResult> };

// What the caller needs to refresh the public page after a change to a live event.
export type TierChange = { eventSlug: string; live: boolean };

const TIER_EDITABLE = new Set(["draft", "rejected", "published"]);

async function ownedEvent(db: Db, organizerId: string, eventId: string) {
  const [event] = await db
    .select({ id: events.id, slug: events.slug, status: events.status, timezone: events.timezone, endsAt: events.endsAt })
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.organizerId, organizerId)));
  if (!event) throw new AppError("NOT_FOUND", "Event not found.");
  if (!TIER_EDITABLE.has(event.status)) throw new AppError("CONFLICT", LOCKED_MESSAGE[event.status] ?? "This event can't be changed.");
  return event;
}

function fieldError(field: string, message: string): never {
  throw new AppError("VALIDATION_ERROR", message, { [field]: [message] });
}

// The form's sales dates as moments on the event's clock, checked against the event.
function salesWindow(input: Tier, event: { timezone: string; endsAt: Date }) {
  const salesStartAt = input.salesStartDate ? zonedTimeToUtc(input.salesStartDate, input.salesStartTime, event.timezone) : null;
  const salesEndAt = input.salesEndDate ? zonedTimeToUtc(input.salesEndDate, input.salesEndTime, event.timezone) : null;
  if (salesStartAt && salesEndAt && salesEndAt <= salesStartAt) fieldError("salesEndTime", "Sales must end after they start.");
  if (salesEndAt && salesEndAt > event.endsAt) fieldError("salesEndDate", "Sales must end by the time the event ends.");
  if (salesStartAt && salesStartAt >= event.endsAt) fieldError("salesStartDate", "Sales must start before the event ends.");
  return { salesStartAt, salesEndAt };
}

function columns(input: Tier, event: { timezone: string; endsAt: Date }) {
  return {
    name: input.name,
    description: input.description || null,
    priceMinor: input.price,
    quantity: input.quantity,
    ticketsPerUnit: input.ticketsPerUnit,
    minPerOrder: input.minPerOrder,
    maxPerOrder: input.maxPerOrder,
    visibility: input.visibility,
    isTransferable: input.isTransferable,
    ...salesWindow(input, event),
  };
}

// Adds ticket types in one insert: all of them or none. A field error names the ticket type it's
// on ("tiers.1.price"), matching the add form's field names.
export async function createTiers(db: Db, organizerId: string, eventId: string, inputs: Tier[]): Promise<TierChange> {
  const event = await ownedEvent(db, organizerId, eventId);
  const rows: PgInsertValue<typeof ticketTiers>[] = [];
  for (const [index, input] of inputs.entries()) {
    try {
      if (input.visibility === "presale" && !input.presaleCode) fieldError("presaleCode", "Choose the code buyers will enter.");
      const values = columns(input, event);
      const presalePasswordHash = input.visibility === "presale" ? await hashPresaleCode(input.presaleCode) : null;
      rows.push({
        ...values,
        eventId: event.id,
        presalePasswordHash,
        // New tiers go to the end of the list, in the order they were entered.
        sortOrder: sql`(select coalesce(max(${ticketTiers.sortOrder}), -1) + ${index + 1} from ${ticketTiers} where ${ticketTiers.eventId} = ${event.id})`,
      });
    } catch (error) {
      if (!(error instanceof AppError) || !error.fields) throw error;
      const fields = Object.fromEntries(Object.entries(error.fields).map(([field, messages]) => [`tiers.${index}.${field}`, messages]));
      throw new AppError(error.code, `Ticket type ${index + 1}: ${error.message}`, fields);
    }
  }

  await db.insert(ticketTiers).values(rows);
  return { eventSlug: event.slug, live: event.status === "published" };
}

// On a live event, what buyers already paid for can't change underneath them: price and group
// size are fixed once any have sold, and the quantity can't drop below what's sold or in carts.
export async function updateTier(db: Db, stock: StockDeps, organizerId: string, tierId: string, input: Tier): Promise<TierChange> {
  const [found] = await db.select({ eventId: ticketTiers.eventId }).from(ticketTiers).where(eq(ticketTiers.id, tierId));
  if (!found) throw new AppError("NOT_FOUND", "Ticket type not found.");
  const event = await ownedEvent(db, organizerId, found.eventId);
  const live = event.status === "published";
  const values = columns(input, event);
  const newHash = input.visibility === "presale" && input.presaleCode ? await hashPresaleCode(input.presaleCode) : null;

  let moved = 0;
  try {
    await db.transaction(async (tx) => {
      const [tier] = await tx.select().from(ticketTiers).where(eq(ticketTiers.id, tierId)).for("update");
      if (!tier) throw new AppError("NOT_FOUND", "Ticket type not found.");
      if (tier.soldCount > 0) {
        if (values.priceMinor !== tier.priceMinor) fieldError("price", "The price can't change once tickets have sold. Add a new ticket type instead.");
        if (values.ticketsPerUnit !== tier.ticketsPerUnit) fieldError("ticketsPerUnit", "The group size can't change once tickets have sold.");
      }
      if (values.quantity < tier.soldCount) fieldError("quantity", `${tier.soldCount.toLocaleString("en-NG")} have already sold, so the quantity can't go lower.`);
      const presalePasswordHash = input.visibility !== "presale" ? null : (newHash ?? tier.presalePasswordHash);
      if (input.visibility === "presale" && !presalePasswordHash) fieldError("presaleCode", "Choose the code buyers will enter.");

      const delta = values.quantity - tier.quantity;
      if (live && delta !== 0) {
        const result = await stock.adjust(event.id, tier.id, delta);
        if (result === "short") {
          fieldError("quantity", "Some of those tickets are in buyers' carts right now. Try a higher number, or again in a few minutes.");
        }
        if (result === "ok") moved = delta;
        // "absent": the counter is rebuilt from Postgres on the next reservation, so check holds here.
        if (result === "absent" && delta < 0) {
          const held = await heldUnits(tx, event.id, tier.id);
          if (values.quantity < tier.soldCount + held) {
            fieldError("quantity", "Some of those tickets are in buyers' carts right now. Try a higher number, or again in a few minutes.");
          }
        }
      }
      await tx.update(ticketTiers).set({ ...values, presalePasswordHash }).where(eq(ticketTiers.id, tier.id));
    });
  } catch (error) {
    // The counter moved but the row didn't: put the counter back.
    if (moved !== 0) {
      await stock.adjust(event.id, tierId, -moved).catch((undo: unknown) =>
        logger.error("Couldn't undo a stock change; the counter needs rebuilding", { tierId, error: String(undo) }),
      );
    }
    throw error;
  }
  return { eventSlug: event.slug, live };
}

// Units of a tier in active Postgres holds: the fallback when the Redis counter is missing.
export async function heldUnits(db: Db, eventId: string, tierId: string): Promise<number> {
  const active = await db
    .select({ items: bookingReservations.items })
    .from(bookingReservations)
    .where(and(eq(bookingReservations.eventId, eventId), eq(bookingReservations.status, "active"), gt(bookingReservations.expiresAt, new Date())));
  return active.flatMap((row) => row.items).filter((item) => item.tierId === tierId).reduce((sum, item) => sum + item.quantity, 0);
}

// Only a ticket type nobody has ordered or is holding can go; otherwise hide it instead.
export async function deleteTier(db: Db, organizerId: string, tierId: string): Promise<TierChange> {
  const [found] = await db.select({ eventId: ticketTiers.eventId, soldCount: ticketTiers.soldCount }).from(ticketTiers).where(eq(ticketTiers.id, tierId));
  if (!found) throw new AppError("NOT_FOUND", "Ticket type not found.");
  const event = await ownedEvent(db, organizerId, found.eventId);

  const [ordered] = await db.select({ id: orderItems.id }).from(orderItems).where(eq(orderItems.tierId, tierId)).limit(1);
  if (found.soldCount > 0 || ordered) throw new AppError("CONFLICT", "This ticket type has orders, so it can't be deleted. Hide it instead.");
  if ((await heldUnits(db, event.id, tierId)) > 0) throw new AppError("CONFLICT", "Some of these tickets are in buyers' carts right now. Hide it instead, or try again later.");

  await db.delete(ticketTiers).where(eq(ticketTiers.id, tierId));
  return { eventSlug: event.slug, live: event.status === "published" };
}
