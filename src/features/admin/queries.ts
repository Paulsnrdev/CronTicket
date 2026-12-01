import "server-only";

import { count, eq } from "drizzle-orm";

import { getDb } from "@/db";
import { events, organizerProfiles, users } from "@/db/schema";

export async function getPlatformCounts() {
  const db = getDb();
  const total = async (query: Promise<{ n: number }[]>) => (await query)[0]?.n ?? 0;

  const [userCount, organizerCount, eventCount, publishedCount] = await Promise.all([
    total(db.select({ n: count() }).from(users)),
    total(db.select({ n: count() }).from(organizerProfiles)),
    total(db.select({ n: count() }).from(events)),
    total(db.select({ n: count() }).from(events).where(eq(events.status, "published"))),
  ]);
  return { userCount, organizerCount, eventCount, publishedCount };
}
