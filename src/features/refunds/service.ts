import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { accessKeyMatches, orderLink } from "@/features/orders/access";
import { refundDeclinedMessage, refundStartedMessage, type EmailMessage } from "@/lib/email/templates";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { formatMoney } from "@/lib/money";
import type { Paystack } from "@/lib/paystack";

const { auditLogs, events, ledgerEntries, orderItems, orders, payments, refundRequests, refunds, tickets } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export type RefundDeps = {
  paystack: Paystack;
  send: (message: EmailMessage) => Promise<void>;
  appUrl: string;
  // Rebuilds the buyer's order link for emails (features/orders/access.ts).
  orderSecret: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;
// Under the "until_7_days" policy a buyer can ask up to 7 days before the event starts.
export const REQUEST_WINDOW_MS = 7 * DAY_MS;

// The ticket price after any discount: what a refund returns. Fees aren't refunded (decided
// 2026-12-11), because Paystack keeps its charge and the service fee paid for the booking.
export const refundableMinor = (order: { subtotalMinor: number; discountMinor: number }) => order.subtotalMinor - order.discountMinor;

type EligibilityInput = {
  status: (typeof schema.orderStatus.enumValues)[number];
  isComplimentary: boolean;
  refundPolicy: (typeof schema.refundPolicy.enumValues)[number];
  subtotalMinor: number;
  discountMinor: number;
  startsAt: Date;
  tickets: { checkedInAt: Date | null; transferred: boolean }[];
};

// Why a buyer can't ask for a refund, or null when they can. An admin can refund regardless.
export function requestBlocker(order: EligibilityInput, now: Date): string | null {
  if (order.status !== "paid" || order.isComplimentary || refundableMinor(order) <= 0) return "This order has nothing to refund.";
  if (order.refundPolicy !== "until_7_days") return "This event doesn't offer refunds unless it's cancelled.";
  if (now.getTime() > order.startsAt.getTime() - REQUEST_WINDOW_MS) return "Refunds closed 7 days before the event.";
  if (order.tickets.some((t) => t.checkedInAt)) return "A ticket on this order has been used.";
  if (order.tickets.some((t) => t.transferred)) return "A ticket on this order was given to someone else.";
  return null;
}

// A buyer's request, from their order link (the key proves it's their order; guests have no account).
export async function requestRefund(db: Db, link: { reference: string; key: string }, reason: string, now: Date): Promise<void> {
  const [order] = await db
    .select({
      id: orders.id,
      userId: orders.userId,
      accessKeyHash: orders.accessKeyHash,
      status: orders.status,
      isComplimentary: orders.isComplimentary,
      refundPolicy: orders.refundPolicy,
      subtotalMinor: orders.subtotalMinor,
      discountMinor: orders.discountMinor,
      startsAt: events.startsAt,
    })
    .from(orders)
    .innerJoin(events, eq(events.id, orders.eventId))
    .where(eq(orders.reference, link.reference));
  if (!order || !accessKeyMatches(link.key, order.accessKeyHash)) throw new AppError("NOT_FOUND", "Order not found.");

  const rows = await db
    .select({ checkedInAt: tickets.checkedInAt, ownerUserId: tickets.ownerUserId })
    .from(tickets)
    .innerJoin(orderItems, eq(orderItems.id, tickets.orderItemId))
    .where(eq(orderItems.orderId, order.id));
  const blocker = requestBlocker(
    { ...order, tickets: rows.map((t) => ({ checkedInAt: t.checkedInAt, transferred: order.userId !== null && t.ownerUserId !== order.userId })) },
    now,
  );
  if (blocker) throw new AppError("CONFLICT", blocker);

  const [refunded] = await db
    .select({ id: refunds.id })
    .from(refunds)
    .where(and(eq(refunds.orderId, order.id), eq(refunds.reversesSale, true), inArray(refunds.status, ["pending", "processed"])));
  if (refunded) throw new AppError("CONFLICT", "This order is already being refunded.");

  // The partial unique index allows one pending request per order.
  const [created] = await db.insert(refundRequests).values({ orderId: order.id, reason }).onConflictDoNothing().returning({ id: refundRequests.id });
  if (!created) throw new AppError("CONFLICT", "You've already asked. We'll email you when it's decided.");
}

export type RefundOutcome = "started" | "unconfirmed" | "cancelled";

// Refunds an order's ticket price and cancels its tickets at once, so they can't be used while the
// money is on its way. One refund per order: the order row is locked while checking, so two admins
// (or an admin and a request approval) can't both refund it. The organizer's share comes back
// from their balance when Paystack confirms (settleSaleRefund).
export async function refundOrder(db: Db, deps: RefundDeps, actorId: string, orderId: string, reason: string, now: Date): Promise<RefundOutcome> {
  const started = await db.transaction(async (tx) => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
    if (!order) throw new AppError("NOT_FOUND", "Order not found.");
    if (order.isComplimentary) throw new AppError("CONFLICT", "Complimentary tickets weren't paid for, so there's nothing to refund.");
    if (order.status !== "paid") throw new AppError("CONFLICT", "Only paid orders can be refunded.");
    const [existing] = await tx
      .select({ id: refunds.id })
      .from(refunds)
      .where(and(eq(refunds.orderId, order.id), eq(refunds.reversesSale, true), inArray(refunds.status, ["pending", "processed"])));
    if (existing) throw new AppError("CONFLICT", "This order is already being refunded.");

    const amountMinor = refundableMinor(order);
    // The payment that issued the tickets. A later duplicate payment is refunded on its own.
    const [payment] = await tx
      .select({ id: payments.id, reference: payments.reference })
      .from(payments)
      .where(and(eq(payments.orderId, order.id), eq(payments.status, "success")))
      .orderBy(asc(payments.paidAt))
      .limit(1);
    if (amountMinor > 0 && !payment) throw new AppError("CONFLICT", "No successful payment found for this order.");

    await tx
      .update(tickets)
      .set({ status: "refunded", tokenVersion: sql`${tickets.tokenVersion} + 1` })
      .where(and(eq(tickets.status, "valid"), inArray(tickets.orderItemId, tx.select({ id: orderItems.id }).from(orderItems).where(eq(orderItems.orderId, order.id)))));

    let refundId: string | null = null;
    if (amountMinor > 0 && payment) {
      const [refund] = await tx
        .insert(refunds)
        .values({ orderId: order.id, paymentId: payment.id, amountMinor, reason, initiatedBy: actorId, reversesSale: true })
        .returning({ id: refunds.id });
      refundId = refund.id;
    } else {
      // A fully discounted order: nothing to send back, and nothing was credited to the organizer.
      await tx.update(orders).set({ status: "refunded" }).where(eq(orders.id, order.id));
    }

    await tx
      .update(refundRequests)
      .set({ status: "approved", decidedBy: actorId, decidedAt: now })
      .where(and(eq(refundRequests.orderId, order.id), eq(refundRequests.status, "pending")));
    await tx.insert(auditLogs).values({ actorId, action: "order.refunded", targetType: "order", targetId: order.id, metadata: { amountMinor, reason } });
    return { order, amountMinor, refundId, paymentReference: payment?.reference ?? null };
  });

  if (!started.refundId || !started.paymentReference) return "cancelled";

  try {
    const { providerRefundId } = await deps.paystack.refund(started.paymentReference, started.amountMinor);
    if (providerRefundId) await db.update(refunds).set({ providerRefundId }).where(eq(refunds.id, started.refundId));
  } catch (error) {
    // Not retried: Paystack allows several partial refunds of one payment, so a retry after a
    // timeout could pay twice. The refund stays pending; its webhook settles it if it went through.
    logger.error("Refund request to Paystack not confirmed", { refundId: started.refundId, error: String(error) });
    return "unconfirmed";
  }

  await tellBuyer(deps, () =>
    refundStartedMessage({
      to: started.order.buyerEmail,
      name: started.order.buyerName,
      reference: started.order.reference,
      amount: formatMoney(started.amountMinor, started.order.currency),
      url: orderLink(deps.appUrl, started.order.reference, deps.orderSecret),
    }),
  );
  return "started";
}

export async function approveRequest(db: Db, deps: RefundDeps, actorId: string, requestId: string, now: Date): Promise<RefundOutcome> {
  const [request] = await db.select().from(refundRequests).where(eq(refundRequests.id, requestId));
  if (!request) throw new AppError("NOT_FOUND", "Refund request not found.");
  if (request.status !== "pending") throw new AppError("CONFLICT", "This request has already been decided.");
  return refundOrder(db, deps, actorId, request.orderId, `Buyer request: ${request.reason}`, now);
}

export async function declineRequest(db: Db, deps: RefundDeps, actorId: string, requestId: string, note: string, now: Date): Promise<void> {
  const declined = await db.transaction(async (tx) => {
    const [request] = await tx
      .update(refundRequests)
      .set({ status: "declined", decidedBy: actorId, decidedAt: now, decisionNote: note })
      .where(and(eq(refundRequests.id, requestId), eq(refundRequests.status, "pending")))
      .returning();
    if (!request) throw new AppError("CONFLICT", "This request has already been decided.");
    await tx.insert(auditLogs).values({ actorId, action: "refund_request.declined", targetType: "order", targetId: request.orderId, metadata: { note } });
    const [order] = await tx.select().from(orders).where(eq(orders.id, request.orderId));
    return order;
  });
  await tellBuyer(deps, () =>
    refundDeclinedMessage({
      to: declined.buyerEmail,
      name: declined.buyerName,
      reference: declined.reference,
      note,
      url: orderLink(deps.appUrl, declined.reference, deps.orderSecret),
    }),
  );
}

// For a refund Paystack never confirmed receiving: once an admin has checked the Paystack dashboard
// and found no refund there, this frees the order to be refunded again. Its tickets stay cancelled.
export async function markRefundFailed(db: Db, actorId: string, refundId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [refund] = await tx
      .update(refunds)
      .set({ status: "failed" })
      .where(and(eq(refunds.id, refundId), eq(refunds.status, "pending"), isNull(refunds.providerRefundId)))
      .returning({ orderId: refunds.orderId });
    if (!refund) throw new AppError("CONFLICT", "Only a refund Paystack never confirmed can be marked as failed.");
    await tx.insert(auditLogs).values({ actorId, action: "refund.marked_failed", targetType: "order", targetId: refund.orderId });
  });
}

// Paystack confirmed an admin refund: the order is refunded and the organizer's share of the sale
// leaves their available balance. If the sale is still pending, the next release moves it to
// available and the two cancel out. The ledger's unique key allows this once per refund.
export async function settleSaleRefund(db: Db, refund: { id: string; orderId: string }): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.update(orders).set({ status: "refunded" }).where(and(eq(orders.id, refund.orderId), eq(orders.status, "paid")));
    const [sale] = await tx
      .select({ organizerId: ledgerEntries.organizerId, amountMinor: ledgerEntries.amountMinor, currency: ledgerEntries.currency })
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.orderId, refund.orderId), eq(ledgerEntries.type, "sale")));
    if (!sale) return;
    await tx
      .insert(ledgerEntries)
      .values({ organizerId: sale.organizerId, type: "refund", bucket: "available", amountMinor: -sale.amountMinor, currency: sale.currency, orderId: refund.orderId, refundId: refund.id })
      .onConflictDoNothing();
  });
}

// The buyer's email is a courtesy: the refund itself has already happened.
async function tellBuyer(deps: RefundDeps, message: () => EmailMessage) {
  try {
    await deps.send(message());
  } catch (error) {
    logger.error("Refund email not sent", { error: String(error) });
  }
}
