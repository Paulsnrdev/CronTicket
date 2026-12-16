import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";

const { events, orderItems, orders, ticketTiers } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// A sale: a paid order that wasn't given away. Complimentary tickets are counted on their own.
const isSale = and(eq(orders.status, "paid"), eq(orders.isComplimentary, false));

// Money columns, all from the snapshots taken when each order was priced:
// gross — ticket sales after discounts; commission — CronTicket's, whoever paid it;
// processing — what buyers paid on top for Paystack; net — what the organizer earns (gross, less
// the commission when the event absorbs it). Net matches the ledger's sale entries.
const money = {
  orders: sql<number>`count(${orders.id})::int`,
  grossMinor: sql<number>`coalesce(sum(${orders.subtotalMinor} - ${orders.discountMinor}), 0)::bigint`.mapWith(Number),
  discountMinor: sql<number>`coalesce(sum(${orders.discountMinor}), 0)::bigint`.mapWith(Number),
  commissionMinor: sql<number>`coalesce(sum(${orders.commissionMinor}), 0)::bigint`.mapWith(Number),
  processingMinor: sql<number>`coalesce(sum(${orders.buyerFeeMinor} - case when ${orders.feeBearer} = 'buyer' then ${orders.commissionMinor} else 0 end), 0)::bigint`.mapWith(
    Number,
  ),
  netMinor: sql<number>`coalesce(sum(${orders.subtotalMinor} - ${orders.discountMinor} - case when ${orders.feeBearer} = 'organizer' then ${orders.commissionMinor} else 0 end), 0)::bigint`.mapWith(
    Number,
  ),
};

export async function eventSales(db: Db, organizerId: string, eventId: string) {
  const [row] = await db
    .select(money)
    .from(orders)
    .innerJoin(events, eq(events.id, orders.eventId))
    .where(and(eq(orders.eventId, eventId), eq(events.organizerId, organizerId), isSale));
  return row;
}

// Per ticket type: units sold, complimentary and left, and sales before order-level discounts.
export async function salesByTier(db: Db, organizerId: string, eventId: string) {
  const items = db
    .select({
      tierId: orderItems.tierId,
      sold: sql<number>`coalesce(sum(${orderItems.quantity}) filter (where not ${orders.isComplimentary}), 0)::int`.as("sold"),
      complimentary: sql<number>`coalesce(sum(${orderItems.quantity}) filter (where ${orders.isComplimentary}), 0)::int`.as("complimentary"),
      revenueMinor: sql<number>`coalesce(sum(${orderItems.unitPriceMinor} * ${orderItems.quantity}) filter (where not ${orders.isComplimentary}), 0)::bigint`.as(
        "revenue_minor",
      ),
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(eq(orders.eventId, eventId), eq(orders.status, "paid")))
    .groupBy(orderItems.tierId)
    .as("items");

  const rows = await db
    .select({
      tierId: ticketTiers.id,
      name: ticketTiers.name,
      quantity: ticketTiers.quantity,
      soldCount: ticketTiers.soldCount,
      sold: sql<number>`coalesce(${items.sold}, 0)::int`,
      complimentary: sql<number>`coalesce(${items.complimentary}, 0)::int`,
      revenueMinor: sql<number>`coalesce(${items.revenueMinor}, 0)::bigint`.mapWith(Number),
    })
    .from(ticketTiers)
    .innerJoin(events, eq(events.id, ticketTiers.eventId))
    .leftJoin(items, eq(items.tierId, ticketTiers.id))
    .where(and(eq(ticketTiers.eventId, eventId), eq(events.organizerId, organizerId)))
    .orderBy(asc(ticketTiers.sortOrder), asc(ticketTiers.priceMinor));
  // `soldCount` includes complimentary units, so what's left comes from it.
  return rows.map(({ soldCount, ...row }) => ({ ...row, left: Math.max(0, row.quantity - soldCount) }));
}

// Sales per calendar day on the event's clock. Grouped by position (1), because the day expression
// carries the time zone as a parameter.
export async function dailySales(db: Db, organizerId: string, eventId: string, timeZone: string) {
  const day = sql<string>`to_char(${orders.paidAt} at time zone ${timeZone}, 'YYYY-MM-DD')`;
  const scope = and(eq(orders.eventId, eventId), eq(events.organizerId, organizerId), isSale);
  const [revenue, units] = await Promise.all([
    db
      .select({ day, orders: money.orders, grossMinor: money.grossMinor })
      .from(orders)
      .innerJoin(events, eq(events.id, orders.eventId))
      .where(scope)
      .groupBy(sql`1`),
    db
      .select({ day, units: sql<number>`sum(${orderItems.quantity})::int` })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .innerJoin(events, eq(events.id, orders.eventId))
      .where(scope)
      .groupBy(sql`1`),
  ]);
  const unitsByDay = new Map(units.map((row) => [row.day, row.units]));
  return new Map(revenue.map((row) => [row.day, { orders: row.orders, grossMinor: row.grossMinor, units: unitsByDay.get(row.day) ?? 0 }]));
}

// Every event of the organizer with its sales, for the dashboard home.
export async function salesByEvent(db: Db, organizerId: string) {
  return db
    .select({ id: events.id, title: events.title, status: events.status, startsAt: events.startsAt, endsAt: events.endsAt, timezone: events.timezone, ...money })
    .from(events)
    .leftJoin(orders, and(eq(orders.eventId, events.id), isSale))
    .where(eq(events.organizerId, organizerId))
    .groupBy(events.id)
    .orderBy(desc(events.startsAt));
}
