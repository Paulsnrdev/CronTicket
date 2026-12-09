import { asc, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";

import { accessKeyMatches } from "./access";

const { events, orderItems, orders, tickets } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export type OrderWithTickets = NonNullable<Awaited<ReturnType<typeof getOrderWithTickets>>>;

// Everything the order page, the ticket PDF and the confirmation email show. Callers must have
// checked the buyer's right to see it (the order link's key, or the order's own id from fulfilment).
export async function getOrderWithTickets(db: Db, orderId: string) {
  const [order] = await db
    .select({
      id: orders.id,
      reference: orders.reference,
      status: orders.status,
      buyerName: orders.buyerName,
      buyerEmail: orders.buyerEmail,
      currency: orders.currency,
      subtotalMinor: orders.subtotalMinor,
      discountMinor: orders.discountMinor,
      buyerFeeMinor: orders.buyerFeeMinor,
      commissionMinor: orders.commissionMinor,
      feeBearer: orders.feeBearer,
      totalMinor: orders.totalMinor,
      refundPolicy: orders.refundPolicy,
      paidAt: orders.paidAt,
      confirmationSentAt: orders.confirmationSentAt,
      event: {
        title: events.title,
        slug: events.slug,
        startsAt: events.startsAt,
        endsAt: events.endsAt,
        timezone: events.timezone,
        format: events.format,
        venueName: events.venueName,
        address: events.address,
        city: events.city,
        onlineUrl: events.onlineUrl,
        minAge: events.minAge,
      },
    })
    .from(orders)
    .innerJoin(events, eq(events.id, orders.eventId))
    .where(eq(orders.id, orderId));
  if (!order) return null;

  const rows = await db
    .select({
      id: tickets.id,
      code: tickets.code,
      tokenVersion: tickets.tokenVersion,
      tierName: orderItems.tierName,
      holderName: tickets.holderName,
      status: tickets.status,
      checkedInAt: tickets.checkedInAt,
    })
    .from(tickets)
    .innerJoin(orderItems, eq(orderItems.id, tickets.orderItemId))
    .where(eq(orderItems.orderId, orderId))
    .orderBy(asc(orderItems.tierName), asc(tickets.seq));

  return { ...order, tickets: rows };
}

// A guest's order, by the reference and key in their order link. A wrong key looks exactly like a
// missing order, so the link can't be used to discover which references exist.
export async function getGuestOrder(db: Db, reference: string, key: string): Promise<OrderWithTickets | null> {
  const [order] = await db
    .select({ id: orders.id, accessKeyHash: orders.accessKeyHash })
    .from(orders)
    .where(eq(orders.reference, reference));
  if (!order || !accessKeyMatches(key, order.accessKeyHash)) return null;
  return getOrderWithTickets(db, order.id);
}
