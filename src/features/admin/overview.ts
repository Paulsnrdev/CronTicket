import { and, count, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { alias, type PgDatabase, type PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";

const { events, ledgerEntries, orderItems, orders, organizerProfiles, organizerVerifications, payouts, refundRequests, refunds, users } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export const PLATFORM_TZ = "Africa/Lagos";

const total = async (query: Promise<{ n: number }[]>) => (await query)[0]?.n ?? 0;
const sumMinor = (column: unknown) => sql<number>`coalesce(sum(${column}), 0)::bigint`.mapWith(Number);

export type DaySales = { orders: number; tickets: number; grossMinor: number; commissionMinor: number };

// Paid, non-complimentary orders per Lagos day, all time: the chart and the period totals both come
// from this. Gross is ticket sales after discounts; commission is CronTicket's, whoever paid it.
// Refunded orders drop out, as in the organizer's analytics.
export async function dailyPlatformSales(db: Db): Promise<Map<string, DaySales>> {
  const day = sql<string>`to_char(${orders.paidAt} at time zone ${PLATFORM_TZ}, 'YYYY-MM-DD')`;
  const isSale = and(eq(orders.status, "paid"), eq(orders.isComplimentary, false));
  const [money, units] = await Promise.all([
    db
      .select({
        day,
        orders: sql<number>`count(*)::int`,
        grossMinor: sumMinor(sql`${orders.subtotalMinor} - ${orders.discountMinor}`),
        commissionMinor: sumMinor(orders.commissionMinor),
      })
      .from(orders)
      .where(isSale)
      .groupBy(sql`1`),
    db
      .select({ day, tickets: sql<number>`sum(${orderItems.quantity} * ${orderItems.ticketsPerUnit})::int` })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(isSale)
      .groupBy(sql`1`),
  ]);
  const tickets = new Map(units.map((row) => [row.day, row.tickets]));
  return new Map(money.map(({ day: d, ...row }) => [d, { ...row, tickets: tickets.get(d) ?? 0 }]));
}

// Money Paystack has confirmed going back to buyers since `from`.
export async function refundedSince(db: Db, from: Date | null): Promise<number> {
  const [row] = await db
    .select({ n: sumMinor(refunds.amountMinor) })
    .from(refunds)
    .where(and(eq(refunds.status, "processed"), from ? sql`${refunds.processedAt} >= ${from}` : undefined));
  return row.n;
}

// Sales not yet paid out (pending and available) plus payouts requested but not yet sent: what
// CronTicket still owes organizers.
export async function owedToOrganizers(db: Db): Promise<number> {
  const [[ledger], [unsent]] = await Promise.all([
    db.select({ n: sumMinor(ledgerEntries.amountMinor) }).from(ledgerEntries).where(inArray(ledgerEntries.bucket, ["pending", "available"])),
    db.select({ n: sumMinor(payouts.amountMinor) }).from(payouts).where(inArray(payouts.status, ["requested", "approved", "processing"])),
  ]);
  return ledger.n + unsent.n;
}

const later = alias(refunds, "later");

// Work waiting for an admin, each linking to its queue.
export async function attentionCounts(db: Db) {
  const [eventsToReview, payoutsToApprove, payoutsToSend, payoutsSending, refundRequestsWaiting, refundsToCheck, ordersToReview, bannersToReview, logosToReview, organizersToVerify] = await Promise.all([
    total(db.select({ n: count() }).from(events).where(eq(events.status, "pending_review"))),
    total(db.select({ n: count() }).from(payouts).where(eq(payouts.status, "requested"))),
    total(db.select({ n: count() }).from(payouts).where(eq(payouts.status, "approved"))),
    total(db.select({ n: count() }).from(payouts).where(eq(payouts.status, "processing"))),
    total(db.select({ n: count() }).from(refundRequests).where(eq(refundRequests.status, "pending"))),
    // Refunds Paystack never confirmed, and failed ones nobody has redone yet.
    total(
      db
        .select({ n: count() })
        .from(refunds)
        .where(
          sql`(${refunds.status} = 'pending' and ${refunds.providerRefundId} is null) or (${refunds.status} = 'failed' and not exists (${db
            .select({ one: sql`1` })
            .from(later)
            .where(and(eq(later.paymentId, refunds.paymentId), inArray(later.status, ["pending", "processed"])))}))`,
        ),
    ),
    total(db.select({ n: count() }).from(orders).where(eq(orders.status, "needs_review"))),
    total(db.select({ n: count() }).from(events).where(isNotNull(events.pendingBannerUrl))),
    total(db.select({ n: count() }).from(organizerProfiles).where(isNotNull(organizerProfiles.pendingLogoUrl))),
    total(db.select({ n: count() }).from(organizerVerifications).where(eq(organizerVerifications.status, "pending"))),
  ]);
  return {
    organizersToVerify,
    eventsToReview,
    imagesToReview: bannersToReview + logosToReview,
    payoutsToApprove,
    payoutsToSend,
    payoutsSending,
    refundRequestsWaiting,
    refundsToCheck,
    ordersToReview,
  };
}

export async function platformCounts(db: Db) {
  const [userCount, organizerCount, liveEvents, suspendedUsers] = await Promise.all([
    total(db.select({ n: count() }).from(users)),
    total(db.select({ n: count() }).from(organizerProfiles)),
    total(db.select({ n: count() }).from(events).where(and(eq(events.status, "published"), sql`${events.endsAt} > now()`))),
    total(db.select({ n: count() }).from(users).where(eq(users.banned, true))),
  ]);
  return { userCount, organizerCount, liveEvents, suspendedUsers };
}
