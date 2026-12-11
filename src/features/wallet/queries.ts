import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";

const { events, ledgerEntries, orders, payoutAccounts, payouts } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export const IN_FLIGHT = ["requested", "approved", "processing"] as const;
export const LEDGER_PER_PAGE = 50;

// The wallet's four figures. paid_out holds every payout from the moment it's requested, so
// what's still on its way is split out by the payouts' own status.
export async function walletBalances(db: Db, organizerId: string) {
  const [buckets, [onTheWay]] = await Promise.all([
    db
      .select({ bucket: ledgerEntries.bucket, total: sql<number>`sum(${ledgerEntries.amountMinor})::bigint`.mapWith(Number) })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.organizerId, organizerId))
      .groupBy(ledgerEntries.bucket),
    db
      .select({ total: sql<number>`coalesce(sum(${payouts.amountMinor}), 0)::bigint`.mapWith(Number) })
      .from(payouts)
      .where(and(eq(payouts.organizerId, organizerId), inArray(payouts.status, [...IN_FLIGHT]))),
  ]);
  const bucket = (name: string) => buckets.find((row) => row.bucket === name)?.total ?? 0;
  return {
    pendingMinor: bucket("pending"),
    availableMinor: bucket("available"),
    onTheWayMinor: onTheWay.total,
    paidOutMinor: bucket("paid_out") - onTheWay.total,
  };
}

export async function listPayoutAccounts(db: Db, organizerId: string) {
  return db
    .select({
      id: payoutAccounts.id,
      bankName: payoutAccounts.bankName,
      accountName: payoutAccounts.accountName,
      last4: payoutAccounts.accountLast4,
      isDefault: payoutAccounts.isDefault,
      createdAt: payoutAccounts.createdAt,
    })
    .from(payoutAccounts)
    .where(eq(payoutAccounts.organizerId, organizerId))
    .orderBy(desc(payoutAccounts.isDefault), desc(payoutAccounts.createdAt));
}

export async function listPayouts(db: Db, organizerId: string, limit = 20) {
  return db
    .select({
      id: payouts.id,
      reference: payouts.reference,
      amountMinor: payouts.amountMinor,
      status: payouts.status,
      failureReason: payouts.failureReason,
      createdAt: payouts.createdAt,
      paidAt: payouts.paidAt,
      bankName: payoutAccounts.bankName,
      last4: payoutAccounts.accountLast4,
    })
    .from(payouts)
    .innerJoin(payoutAccounts, eq(payoutAccounts.id, payouts.payoutAccountId))
    .where(eq(payouts.organizerId, organizerId))
    .orderBy(desc(payouts.createdAt))
    .limit(limit);
}

// The ledger as the organizer sees it, newest first, with what each entry was for.
export async function ledgerHistory(db: Db, organizerId: string, page: number) {
  return db
    .select({
      id: ledgerEntries.id,
      type: ledgerEntries.type,
      bucket: ledgerEntries.bucket,
      amountMinor: ledgerEntries.amountMinor,
      createdAt: ledgerEntries.createdAt,
      orderReference: orders.reference,
      eventTitle: events.title,
      payoutReference: payouts.reference,
    })
    .from(ledgerEntries)
    .leftJoin(orders, eq(orders.id, ledgerEntries.orderId))
    .leftJoin(events, eq(events.id, orders.eventId))
    .leftJoin(payouts, eq(payouts.id, ledgerEntries.payoutId))
    .where(eq(ledgerEntries.organizerId, organizerId))
    .orderBy(desc(ledgerEntries.createdAt), desc(ledgerEntries.id))
    .limit(LEDGER_PER_PAGE + 1)
    .offset((page - 1) * LEDGER_PER_PAGE);
}
