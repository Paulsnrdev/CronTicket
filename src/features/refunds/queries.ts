import { and, asc, count, desc, eq, isNotNull, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";

const { events, orderItems, orders, refundRequests, refunds, tickets, users } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const orderSummary = {
  id: orders.id,
  reference: orders.reference,
  buyerName: orders.buyerName,
  buyerEmail: orders.buyerEmail,
  currency: orders.currency,
  subtotalMinor: orders.subtotalMinor,
  discountMinor: orders.discountMinor,
  totalMinor: orders.totalMinor,
};

// Buyers' requests waiting for an admin, oldest first.
export async function listPendingRequests(db: Db) {
  return db
    .select({
      id: refundRequests.id,
      reason: refundRequests.reason,
      createdAt: refundRequests.createdAt,
      order: orderSummary,
      event: { title: events.title, startsAt: events.startsAt, timezone: events.timezone },
    })
    .from(refundRequests)
    .innerJoin(orders, eq(orders.id, refundRequests.orderId))
    .innerJoin(events, eq(events.id, orders.eventId))
    .where(eq(refundRequests.status, "pending"))
    .orderBy(asc(refundRequests.createdAt))
    .limit(100);
}

// Every refund, automatic or not, newest first.
export async function listRecentRefunds(db: Db) {
  return db
    .select({
      id: refunds.id,
      amountMinor: refunds.amountMinor,
      status: refunds.status,
      reason: refunds.reason,
      reversesSale: refunds.reversesSale,
      confirmed: sql<boolean>`${refunds.providerRefundId} is not null`,
      createdAt: refunds.createdAt,
      processedAt: refunds.processedAt,
      adminName: users.name,
      order: { reference: orders.reference, currency: orders.currency },
      eventTitle: events.title,
    })
    .from(refunds)
    .innerJoin(orders, eq(orders.id, refunds.orderId))
    .innerJoin(events, eq(events.id, orders.eventId))
    .leftJoin(users, eq(users.id, refunds.initiatedBy))
    .orderBy(desc(refunds.createdAt))
    .limit(50);
}

// One order, looked up by reference, for an admin about to refund it.
export async function findOrderForRefund(db: Db, reference: string) {
  const [order] = await db
    .select({
      ...orderSummary,
      status: orders.status,
      isComplimentary: orders.isComplimentary,
      paidAt: orders.paidAt,
      event: { title: events.title, startsAt: events.startsAt, timezone: events.timezone },
    })
    .from(orders)
    .innerJoin(events, eq(events.id, orders.eventId))
    .where(eq(orders.reference, reference));
  if (!order) return null;

  const [ticketCounts, checkedIn] = await Promise.all([
    db
      .select({ status: tickets.status, n: count() })
      .from(tickets)
      .innerJoin(orderItems, eq(orderItems.id, tickets.orderItemId))
      .where(eq(orderItems.orderId, order.id))
      .groupBy(tickets.status),
    db
      .select({ n: count() })
      .from(tickets)
      .innerJoin(orderItems, eq(orderItems.id, tickets.orderItemId))
      .where(and(eq(orderItems.orderId, order.id), isNotNull(tickets.checkedInAt))),
  ]);
  const byStatus = Object.fromEntries(ticketCounts.map((row) => [row.status, row.n]));
  return { ...order, validTickets: byStatus.valid ?? 0, checkedInTickets: checkedIn[0]?.n ?? 0 };
}

// The buyer's latest request on an order, for their order page.
export async function latestRequest(db: Db, orderId: string) {
  const [request] = await db
    .select({ status: refundRequests.status, decisionNote: refundRequests.decisionNote })
    .from(refundRequests)
    .where(eq(refundRequests.orderId, orderId))
    .orderBy(desc(refundRequests.createdAt))
    .limit(1);
  return request ?? null;
}
