import { and, eq, isNull } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { z } from "zod";

import * as schema from "@/db/schema";
import { settleTransfer, type PayoutDeps } from "@/features/admin/payouts";
import { settleSaleRefund } from "@/features/refunds/service";
import { logger } from "@/lib/logger";

import { fulfilPayment, type FulfilmentDeps } from "./fulfilment";

const { orders, payments, refunds, webhookEvents } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export const paystackEventSchema = z.object({
  event: z.string(),
  data: z.record(z.string(), z.unknown()),
});

export type PaystackEvent = z.infer<typeof paystackEventSchema>;

export type WebhookDeps = FulfilmentDeps & { payouts: PayoutDeps };

const text = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value) : null);

// Handles one signed Paystack event. Nothing in the body is trusted beyond a reference: payments
// are re-verified with Paystack's API. An event is marked processed only after it succeeds, so
// a failure returns an error and Paystack's retries (up to 72 hours) run it again.
export async function handlePaystackEvent(db: Db, deps: WebhookDeps, { event, data }: PaystackEvent, now: Date) {
  // Paystack sends no event id; this key is unique per event, object and status.
  const eventKey = `${event}:${text(data.id) ?? text(data.reference) ?? text(data.transaction_reference)}:${text(data.status)}`;
  await db.insert(webhookEvents).values({ provider: "paystack", eventKey }).onConflictDoNothing();
  const [record] = await db.select().from(webhookEvents).where(eq(webhookEvents.eventKey, eventKey));
  if (record.processedAt) return;

  if (event === "charge.success") {
    const reference = text(data.reference);
    if (reference) await fulfilPayment(db, deps, reference, now);
  } else if (event === "refund.processed" || event === "refund.failed") {
    const reference = text(data.transaction_reference);
    if (reference) await settleRefund(db, reference, event === "refund.processed" ? "processed" : "failed", now);
  } else if (event === "transfer.success" || event === "transfer.failed" || event === "transfer.reversed") {
    // Payouts: the transfer's status is read back from Paystack, not taken from the event.
    const reference = text(data.reference);
    if (reference) await settleTransfer(db, deps.payouts, reference, now);
  }

  await db.update(webhookEvents).set({ processedAt: now }).where(and(eq(webhookEvents.id, record.id), isNull(webhookEvents.processedAt)));
}

// Paystack's answer to a refund we asked for: an automatic one (a payment that issued no tickets)
// or an admin's refund of issued tickets.
async function settleRefund(db: Db, paymentReference: string, status: "processed" | "failed", now: Date) {
  const [payment] = await db.select({ id: payments.id }).from(payments).where(eq(payments.reference, paymentReference));
  if (!payment) return;

  const [refund] = await db
    .update(refunds)
    .set({ status, processedAt: status === "processed" ? now : null })
    .where(and(eq(refunds.paymentId, payment.id), eq(refunds.status, "pending")))
    .returning({ id: refunds.id, orderId: refunds.orderId, reversesSale: refunds.reversesSale });
  if (!refund) return;

  if (status === "failed") {
    logger.error("Paystack couldn't process a refund; an admin needs to follow up", { paymentReference });
    return;
  }
  if (refund.reversesSale) {
    await settleSaleRefund(db, refund);
    return;
  }
  // An order that never got its tickets is now fully refunded. A duplicate payment on a paid
  // order leaves that order as it is.
  await db.update(orders).set({ status: "refunded" }).where(and(eq(orders.id, refund.orderId), eq(orders.status, "needs_review")));
}
