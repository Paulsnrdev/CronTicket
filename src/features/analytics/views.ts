import { and, eq, inArray, lt, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";

const { eventDailyStats, events } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Stores one day's counts. Sets rather than adds, so running the flush again (or for a day that's
// still going) can't count a view twice. Ids that aren't events (a beacon can send any uuid) are
// dropped.
export async function saveDailyViews(db: Db, day: string, counts: [eventId: string, views: number][]): Promise<number> {
  if (counts.length === 0) return 0;
  const known = new Set(
    (await db.select({ id: events.id }).from(events).where(inArray(events.id, counts.map(([id]) => id)))).map((event) => event.id),
  );
  const rows = counts.filter(([id]) => known.has(id)).map(([eventId, views]) => ({ eventId, day, views }));
  if (rows.length === 0) return 0;
  await db
    .insert(eventDailyStats)
    .values(rows)
    .onConflictDoUpdate({ target: [eventDailyStats.eventId, eventDailyStats.day], set: { views: sql`excluded.views` } });
  return rows.length;
}

// Views per day for one event, from Postgres for days older than `before` and from the live
// counts (Redis) from then on, so a day is never counted from both.
export async function dailyViews(db: Db, eventId: string, before: string, recent: Map<string, number>): Promise<Map<string, number>> {
  const stored = await db
    .select({ day: eventDailyStats.day, views: eventDailyStats.views })
    .from(eventDailyStats)
    .where(and(eq(eventDailyStats.eventId, eventId), lt(eventDailyStats.day, before)));
  const views = new Map(stored.map((row) => [row.day, row.views]));
  for (const [day, count] of recent) if (count > 0) views.set(day, count);
  return views;
}
