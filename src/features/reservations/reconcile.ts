import type { Redis } from "@upstash/redis";
import { and, eq, gt, inArray } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { logger } from "@/lib/logger";

import { reconcileCounters } from "./inventory";

const { events, orders, ticketTiers } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Leaves alone any event that sold, refunded or changed a tier this recently: a sale is written to
// Postgres and Redis one after the other, and a count taken between the two would be off by it.
const QUIET_MS = 15 * 60_000;

// Brings every live event's Redis counters back in line with Postgres (the nightly
// `reconcile-inventory` cron). Drift comes from a Redis call that failed after Postgres committed
// (a paid hold that wasn't converted, a release that didn't run). Postgres still refuses to sell
// more than a tier's quantity whatever Redis says; this keeps the "tickets left" answer honest.
export async function reconcileInventory(db: Db, redis: Redis, now: Date) {
  const tiers = await db
    .select({ id: ticketTiers.id, eventId: ticketTiers.eventId, quantity: ticketTiers.quantity, soldCount: ticketTiers.soldCount, updatedAt: ticketTiers.updatedAt })
    .from(ticketTiers)
    .innerJoin(events, eq(events.id, ticketTiers.eventId))
    .where(and(eq(events.status, "published"), gt(events.endsAt, now)));
  if (tiers.length === 0) return { checked: 0, skipped: 0, fixed: 0 };

  const cutoff = new Date(now.getTime() - QUIET_MS);
  const eventIds = [...new Set(tiers.map((tier) => tier.eventId))];
  const recentOrders = await db
    .selectDistinct({ eventId: orders.eventId })
    .from(orders)
    .where(and(inArray(orders.eventId, eventIds), gt(orders.updatedAt, cutoff)));
  const busy = new Set(recentOrders.map((row) => row.eventId));
  for (const tier of tiers) if (tier.updatedAt > cutoff) busy.add(tier.eventId);

  let fixed = 0;
  for (const eventId of eventIds) {
    if (busy.has(eventId)) continue;
    const unsold = tiers.filter((tier) => tier.eventId === eventId).map((tier) => ({ tierId: tier.id, units: tier.quantity - tier.soldCount }));
    const fixes = await reconcileCounters(redis, eventId, unsold, now);
    for (const fix of fixes) logger.warn("Corrected a ticket counter in Redis", { eventId, ...fix });
    fixed += fixes.length;
  }
  return { checked: eventIds.length - busy.size, skipped: busy.size, fixed };
}
