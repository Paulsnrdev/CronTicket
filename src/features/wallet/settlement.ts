import { and, eq, notExists, sql } from "drizzle-orm";
import { z } from "zod";
import { alias, type PgDatabase, type PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { lagosDay } from "@/features/discovery/views";
import { logger } from "@/lib/logger";

const { ledgerEntries, orders, platformSettings } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const DAY_MS = 24 * 60 * 60 * 1000;

// Monday to Friday. Public holidays aren't skipped (decided 2026-12-11).
function nextBusinessDay(day: string): string {
  let t = Date.parse(`${day}T00:00:00Z`);
  do t += DAY_MS;
  while ([0, 6].includes(new Date(t).getUTCDay()));
  return new Date(t).toISOString().slice(0, 10);
}

// The Lagos day a sale paid at `paidAt` becomes available: `days` business days later. Paystack
// settles to us the next business day, so the organizer can't be paid money we don't hold yet.
export function availableOn(paidAt: Date, days = 1): string {
  let day = lagosDay(paidAt);
  for (let i = 0; i < days; i++) day = nextBusinessDay(day);
  return day;
}

// Business days before a sale can be paid out (platform_settings.settlement_days; Phase 8 edits it).
export async function getSettlementDays(db: Db): Promise<number> {
  const [row] = await db.select({ value: platformSettings.value }).from(platformSettings).where(eq(platformSettings.key, "settlement_days"));
  const days = z.int().min(0).max(10).safeParse(row?.value);
  if (!days.success) logger.warn("settlement_days missing or invalid; using 1");
  return days.success ? days.data : 1;
}

const released = alias(ledgerEntries, "released");

// Moves every sale whose day has come from pending to available: a release entry out of pending
// and one into available, per order. The ledger's unique key allows one release per order, so
// running this again (or twice at once) can't move money twice.
export async function releaseSettlements(db: Db, now: Date, days = 1): Promise<number> {
  const today = lagosDay(now);
  const waiting = await db
    .select({ organizerId: ledgerEntries.organizerId, orderId: orders.id, amountMinor: ledgerEntries.amountMinor, currency: ledgerEntries.currency, paidAt: orders.paidAt })
    .from(ledgerEntries)
    .innerJoin(orders, eq(orders.id, ledgerEntries.orderId))
    .where(
      and(
        eq(ledgerEntries.type, "sale"),
        eq(ledgerEntries.bucket, "pending"),
        notExists(db.select({ one: sql`1` }).from(released).where(and(eq(released.type, "release"), eq(released.orderId, ledgerEntries.orderId)))),
      ),
    )
    .limit(5_000);

  let count = 0;
  for (const sale of waiting) {
    if (!sale.paidAt || !sale.orderId || availableOn(sale.paidAt, days) > today) continue;
    const base = { organizerId: sale.organizerId, type: "release" as const, currency: sale.currency, orderId: sale.orderId };
    try {
      await db.transaction(async (tx) => {
        const moved = await tx
          .insert(ledgerEntries)
          .values([
            { ...base, bucket: "pending", amountMinor: -sale.amountMinor },
            { ...base, bucket: "available", amountMinor: sale.amountMinor },
          ])
          .onConflictDoNothing()
          .returning({ id: ledgerEntries.id });
        // Half a pair would unbalance the books: undo it and leave the order for a person.
        if (moved.length === 1) throw new Error("Only one side of the release could be posted");
        if (moved.length === 2) count++;
      });
    } catch (error) {
      logger.error("Settlement release failed for an order", { orderId: sale.orderId, error: String(error) });
    }
  }
  return count;
}
