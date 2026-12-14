import { and, desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { fulfilPayment, type FulfilmentDeps, type FulfilmentOutcome } from "@/features/payments/fulfilment";
import { AppError } from "@/lib/errors";

import type { TransactionView } from "./schemas";

const { auditLogs, events, orders, payments } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export const TRANSACTIONS_PER_PAGE = 50;

export type TransactionFilters = { q: string; view: TransactionView; page: number };

const likeTerm = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

// Every Paystack attempt, newest first, searchable by order reference, payment reference or the
// buyer's email.
export async function listTransactions(db: Db, filters: TransactionFilters) {
  const conditions: (SQL | undefined)[] = [];
  if (filters.view === "paid") conditions.push(eq(payments.status, "success"));
  if (filters.view === "unpaid") conditions.push(inArray(payments.status, ["pending", "failed", "abandoned"]));
  if (filters.view === "review") conditions.push(eq(orders.status, "needs_review"));
  const q = filters.q.trim();
  if (q) conditions.push(or(eq(orders.reference, q.toUpperCase()), eq(payments.reference, q), ilike(orders.buyerEmail, likeTerm(q))));

  const rows = await db
    .select({
      id: payments.id,
      reference: payments.reference,
      amountMinor: payments.amountMinor,
      currency: payments.currency,
      status: payments.status,
      channel: payments.channel,
      feeMinor: payments.providerFeeMinor,
      createdAt: payments.createdAt,
      paidAt: payments.paidAt,
      order: { reference: orders.reference, status: orders.status, buyerName: orders.buyerName, buyerEmail: orders.buyerEmail },
      eventTitle: events.title,
    })
    .from(payments)
    .innerJoin(orders, eq(orders.id, payments.orderId))
    .innerJoin(events, eq(events.id, orders.eventId))
    .where(and(...conditions))
    .orderBy(desc(payments.createdAt))
    .limit(TRANSACTIONS_PER_PAGE + 1)
    .offset((filters.page - 1) * TRANSACTIONS_PER_PAGE);
  return { transactions: rows.slice(0, TRANSACTIONS_PER_PAGE), more: rows.length > TRANSACTIONS_PER_PAGE };
}

// Asks Paystack about an attempt we never heard back on (a missed webhook, a buyer who closed the
// tab). It runs the same fulfilment as the webhook, which verifies with Paystack and can't issue
// tickets twice.
export async function recheckPayment(db: Db, deps: FulfilmentDeps, actorId: string, paymentId: string, now: Date): Promise<FulfilmentOutcome> {
  const [payment] = await db.select({ reference: payments.reference, status: payments.status }).from(payments).where(eq(payments.id, paymentId));
  if (!payment) throw new AppError("NOT_FOUND", "Payment not found.");
  if (payment.status === "success") throw new AppError("CONFLICT", "This payment is already settled.");
  const outcome = await fulfilPayment(db, deps, payment.reference, now);
  await db.insert(auditLogs).values({ actorId, action: "payment.rechecked", targetType: "payment", targetId: paymentId, metadata: { outcome } });
  return outcome;
}
