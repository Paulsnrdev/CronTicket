import { count, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";

const { events, orders, payments, tickets, orderItems } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// "tunde@example.com" → "t***@example.com": enough for the buyer to recognise, not to harvest.
export function maskEmail(email: string): string {
  const [name, domain] = email.split("@");
  return `${name.slice(0, 1)}***@${domain}`;
}

// What the checkout result page shows: nothing beyond the order reference, event and a masked
// email, because anyone holding the payment link can open it.
export async function orderForResult(db: Db, by: { paymentReference: string } | { orderReference: string }) {
  const query = db
    .select({
      orderId: orders.id,
      reference: orders.reference,
      status: orders.status,
      buyerEmail: orders.buyerEmail,
      totalMinor: orders.totalMinor,
      currency: orders.currency,
      reservationId: orders.reservationId,
      eventTitle: events.title,
      eventSlug: events.slug,
    })
    .from(orders)
    .innerJoin(events, eq(events.id, orders.eventId));
  const [order] =
    "paymentReference" in by
      ? await query.innerJoin(payments, eq(payments.orderId, orders.id)).where(eq(payments.reference, by.paymentReference))
      : await query.where(eq(orders.reference, by.orderReference));
  if (!order) return null;

  const [{ issued }] = await db
    .select({ issued: count(tickets.id) })
    .from(tickets)
    .innerJoin(orderItems, eq(orderItems.id, tickets.orderItemId))
    .where(eq(orderItems.orderId, order.orderId));
  return { ...order, maskedEmail: maskEmail(order.buyerEmail), ticketCount: issued };
}
