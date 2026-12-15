import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";

import { accessKeyMatches } from "./access";

const { events, orderItems, orders, payments, refunds, tickets } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export type OrderWithTickets = NonNullable<Awaited<ReturnType<typeof getOrderWithTickets>>>;

// Everything the order page, the ticket PDF and the confirmation email show. Callers must have
// checked the buyer's right to see it (the order link's key, or the order's own id from fulfilment).
export async function getOrderWithTickets(db: Db, orderId: string) {
  const [order] = await db
    .select({
      id: orders.id,
      userId: orders.userId,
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
      isComplimentary: orders.isComplimentary,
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
      ownerUserId: tickets.ownerUserId,
    })
    .from(tickets)
    .innerJoin(orderItems, eq(orderItems.id, tickets.orderItemId))
    .where(eq(orderItems.orderId, orderId))
    .orderBy(asc(orderItems.tierName), asc(tickets.seq));

  // A ticket given to someone else is theirs now: the order link must not show its QR. Only tickets
  // of an order attached to an account can be transferred, so a guest order has none.
  return {
    ...order,
    tickets: rows.map(({ ownerUserId, ...ticket }) => ({
      ...ticket,
      transferred: order.userId !== null && ownerUserId !== order.userId,
    })),
  };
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

// Just the status, for the embed waiting on a payment. Same key as the order link.
export async function getGuestOrderStatus(db: Db, reference: string, key: string) {
  const [order] = await db
    .select({ status: orders.status, accessKeyHash: orders.accessKeyHash })
    .from(orders)
    .where(eq(orders.reference, reference));
  return order && accessKeyMatches(key, order.accessKeyHash) ? order.status : null;
}

// The order a hold became, if any: the embed's checkout reopened after paying shows the tickets
// rather than "this hold has ended".
export async function getReservationOrder(db: Db, reservationId: string) {
  const [order] = await db
    .select({ reference: orders.reference, status: orders.status })
    .from(orders)
    .where(eq(orders.reservationId, reservationId));
  return order ?? null;
}

// The signed-in user's order and payment history, newest first. Checkouts that were never paid
// (still pending, or expired) are left out: nothing happened to the buyer's money.
export async function listMyOrders(db: Db, userId: string) {
  const rows = await db
    .select({
      id: orders.id,
      reference: orders.reference,
      status: orders.status,
      createdAt: orders.createdAt,
      currency: orders.currency,
      subtotalMinor: orders.subtotalMinor,
      discountMinor: orders.discountMinor,
      buyerFeeMinor: orders.buyerFeeMinor,
      commissionMinor: orders.commissionMinor,
      feeBearer: orders.feeBearer,
      totalMinor: orders.totalMinor,
      event: { title: events.title, slug: events.slug, startsAt: events.startsAt, timezone: events.timezone },
    })
    .from(orders)
    .innerJoin(events, eq(events.id, orders.eventId))
    .where(and(eq(orders.userId, userId), inArray(orders.status, ["paid", "refunded", "partially_refunded", "needs_review"])))
    .orderBy(desc(orders.createdAt));
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);
  const [paid, refunded] = await Promise.all([
    db
      .select({ orderId: payments.orderId, amountMinor: payments.amountMinor, channel: payments.channel, paidAt: payments.paidAt })
      .from(payments)
      .where(and(inArray(payments.orderId, ids), eq(payments.status, "success"))),
    db
      .select({ orderId: refunds.orderId, amountMinor: refunds.amountMinor, status: refunds.status, createdAt: refunds.createdAt })
      .from(refunds)
      .where(inArray(refunds.orderId, ids)),
  ]);
  return rows.map((row) => ({
    ...row,
    payments: paid.filter((payment) => payment.orderId === row.id),
    refunds: refunded.filter((refund) => refund.orderId === row.id),
  }));
}
