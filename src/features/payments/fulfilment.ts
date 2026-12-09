import { and, eq, inArray, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import type { HoldItem } from "@/features/reservations/inventory";
import { randomCode } from "@/lib/codes";
import { logger } from "@/lib/logger";
import type { Paystack } from "@/lib/paystack";

const { bookingReservations, events, ledgerEntries, orderItems, orders, payments, refunds, ticketTiers, tickets } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export type FulfilmentDeps = {
  paystack: Paystack;
  // Drops the Redis hold once its tickets are sold (features/reservations/inventory.ts).
  convertHold: (eventId: string, holdId: string, items: HoldItem[]) => Promise<void>;
  // Called whenever an order is known to be paid, possibly more than once: it sends the
  // confirmation email after the response, and the send itself happens only once
  // (features/orders/confirmation.ts).
  orderPaid: (orderId: string) => void;
};

// What happened to a payment, for the result page and the webhook:
// paid — tickets issued (now or earlier); pending — Paystack hasn't settled it yet;
// failed — the attempt failed and can be retried; refunding — money came in but no tickets could be
// issued (sold out after the hold ran out, or a second payment for a paid order), so it's refunded;
// review — Paystack's amount or currency didn't match ours, so a person has to look.
export type FulfilmentOutcome = "paid" | "pending" | "failed" | "refunding" | "review" | "not_found";

class SoldOut extends Error {}

// Issues an order's tickets inside the caller's transaction: takes the stock in Postgres (the
// final oversell guard), creates the tickets, credits the organizer and closes the reservation.
// Throws SoldOut, after which the caller's transaction must not commit this work.
async function issueTickets(tx: Db, order: typeof orders.$inferSelect, now: Date): Promise<HoldItem[]> {
  const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id));

  for (const item of items) {
    const taken = await tx
      .update(ticketTiers)
      .set({ soldCount: sql`${ticketTiers.soldCount} + ${item.quantity}` })
      .where(and(eq(ticketTiers.id, item.tierId), sql`${ticketTiers.soldCount} + ${item.quantity} <= ${ticketTiers.quantity}`))
      .returning({ id: ticketTiers.id });
    if (taken.length === 0) throw new SoldOut();
  }

  const rows = items.flatMap((item) =>
    Array.from({ length: item.quantity * item.ticketsPerUnit }, (_, i) => ({
      orderItemId: item.id,
      eventId: order.eventId,
      tierId: item.tierId,
      seq: i + 1,
      code: randomCode(8),
      holderName: order.buyerName,
      holderEmail: order.buyerEmail,
      ownerUserId: order.userId,
    })),
  );
  // Unique (order_item_id, seq): a second run can't issue a second set.
  await tx.insert(tickets).values(rows);

  // The organizer is owed the ticket price after any discount, less the commission if the event
  // absorbs it. Fees the buyer paid aren't theirs.
  const earned = order.subtotalMinor - order.discountMinor - (order.feeBearer === "organizer" ? order.commissionMinor : 0);
  if (earned > 0) {
    const [event] = await tx.select({ organizerId: events.organizerId }).from(events).where(eq(events.id, order.eventId));
    await tx
      .insert(ledgerEntries)
      .values({ organizerId: event.organizerId, type: "sale", bucket: "pending", amountMinor: earned, currency: order.currency, orderId: order.id })
      .onConflictDoNothing();
  }

  await tx.update(orders).set({ status: "paid", paidAt: now }).where(eq(orders.id, order.id));
  await tx.update(bookingReservations).set({ status: "converted" }).where(eq(bookingReservations.id, order.reservationId));
  return items.map((item) => ({ tierId: item.tierId, quantity: item.quantity }));
}

// Free orders: no payment, tickets straight away. Runs inside startCheckout's transaction.
export async function issueFreeOrder(tx: Db, orderId: string, now: Date): Promise<HoldItem[] | null> {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId));
  try {
    return await tx.transaction((savepoint) => issueTickets(savepoint, order, now));
  } catch (error) {
    if (error instanceof SoldOut) return null;
    throw error;
  }
}

// Confirms one payment attempt with Paystack and acts on it. Safe to run any number of times, from
// the webhook, the result page and the hold-expiry job at once: the payment can move to success
// only once (the idempotency guard), and everything after happens in that same transaction.
export async function fulfilPayment(db: Db, deps: FulfilmentDeps, reference: string, now: Date): Promise<FulfilmentOutcome> {
  const [payment] = await db.select().from(payments).where(eq(payments.reference, reference));
  if (!payment) return "not_found";
  if (payment.status === "success") return outcomeOfSettled(db, deps, payment);
  // Only attempts Paystack never saw (initialize failed) are marked failed by us.
  if (payment.status === "failed") return "failed";

  // The provider decides: never act on what a redirect or webhook body claims.
  const verified = await deps.paystack.verify(reference);
  if (verified.status !== "success") return verified.status === "failed" ? "failed" : "pending";

  if (verified.amountMinor !== payment.amountMinor || verified.currency !== payment.currency) {
    await db.update(orders).set({ status: "needs_review" }).where(and(eq(orders.id, payment.orderId), eq(orders.status, "pending")));
    logger.error("Paystack amount or currency doesn't match the payment; order held for review", {
      reference,
      expected: payment.amountMinor,
      received: verified.amountMinor,
      currency: verified.currency,
    });
    return "review";
  }

  const result = await db.transaction(async (tx) => {
    // The idempotency guard. "abandoned" is included: our expiry job gives up on a payment, then
    // the buyer completes it anyway.
    const [claimed] = await tx
      .update(payments)
      .set({
        status: "success",
        providerTransactionId: String(verified.id),
        channel: verified.channel,
        providerFeeMinor: verified.feesMinor,
        paidAt: verified.paidAt ?? now,
      })
      .where(and(eq(payments.id, payment.id), inArray(payments.status, ["pending", "abandoned"])))
      .returning({ id: payments.id });
    if (!claimed) return { outcome: null };

    const [order] = await tx.select().from(orders).where(eq(orders.id, payment.orderId)).for("update");

    // Still waiting for this payment, or given up on after the hold ran out: issue the tickets
    // if the stock is still there.
    if (order.status === "pending" || order.status === "expired") {
      try {
        const items = await tx.transaction((savepoint) => issueTickets(savepoint, order, now));
        return { outcome: "paid" as const, convert: { eventId: order.eventId, holdId: order.reservationId, items } };
      } catch (error) {
        if (!(error instanceof SoldOut)) throw error;
        await tx.update(orders).set({ status: "needs_review" }).where(eq(orders.id, order.id));
        logger.warn("Payment arrived after its tickets sold out; refunding", { reference });
      }
    } else {
      // A second payment for an order that's already settled (paid in two tabs, say).
      logger.warn("Extra payment for an already settled order; refunding", { reference, orderStatus: order.status });
    }

    const [refund] = await tx
      .insert(refunds)
      .values({
        orderId: order.id,
        paymentId: payment.id,
        amountMinor: payment.amountMinor,
        reason: order.status === "paid" ? "Duplicate payment" : "Tickets sold out before payment completed",
      })
      .returning({ id: refunds.id });
    return { outcome: "refunding" as const, refundId: refund.id };
  });

  // Another run settled this payment first.
  if (result.outcome === null) return outcomeOfSettled(db, deps, payment);

  if (result.outcome === "paid") {
    const { eventId, holdId, items } = result.convert;
    // Postgres has the sale; if Redis misses this, the nightly reconcile corrects the counter.
    await deps.convertHold(eventId, holdId, items).catch((error: unknown) =>
      logger.error("Couldn't convert a paid hold in Redis", { reference, error: String(error) }),
    );
    deps.orderPaid(payment.orderId);
    return "paid";
  }

  await startRefund(db, deps.paystack, result.refundId, reference);
  return "refunding";
}

// Asks Paystack to refund. If the request fails the refund stays pending, visible to admins
// (Phase 8), rather than failing the webhook that brought the payment in.
async function startRefund(db: Db, paystack: Paystack, refundId: string, reference: string) {
  try {
    const { providerRefundId } = await paystack.refund(reference);
    if (providerRefundId) await db.update(refunds).set({ providerRefundId }).where(eq(refunds.id, refundId));
  } catch (error) {
    logger.error("Automatic refund request failed; refund left pending for an admin", { reference, error: String(error) });
  }
}

// A payment settled by an earlier run. Re-announcing a paid order gives an email that failed to
// send another chance; it's never sent twice.
async function outcomeOfSettled(db: Db, deps: FulfilmentDeps, payment: { id: string; orderId: string }): Promise<FulfilmentOutcome> {
  const [refund] = await db.select({ id: refunds.id }).from(refunds).where(eq(refunds.paymentId, payment.id));
  if (refund) return "refunding";
  deps.orderPaid(payment.orderId);
  return "paid";
}
