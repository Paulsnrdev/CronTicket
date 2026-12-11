import "server-only";

import { createHash } from "node:crypto";

import { getRedis } from "@/lib/redis";

// Page views per event, one sorted set per Lagos day. "Trending" adds up the last 7 days.
// Kept 8 days; the nightly flush copies them to event_daily_stats, which keeps them for good.
const RETENTION_SECONDS = 8 * 24 * 60 * 60;
export const RETAINED_DAYS = 8;
const TRENDING_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

// The Lagos calendar day (UTC+1, no daylight saving) as YYYY-MM-DD.
export const lagosDay = (date: Date) => new Date(date.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10);
const dayKey = (date: Date) => `ct:views:${lagosDay(date)}`;

// The days still in Redis, newest first.
export const retainedDays = (now: Date) => Array.from({ length: RETAINED_DAYS }, (_, i) => lagosDay(new Date(now.getTime() - i * DAY_MS)));

// One event's views on each day still in Redis.
export async function recentViews(eventId: string, now = new Date()): Promise<Map<string, number>> {
  const days = retainedDays(now);
  const scores = await days.reduce((pipeline, day) => pipeline.zscore(`ct:views:${day}`, eventId), getRedis().pipeline()).exec<(number | null)[]>();
  return new Map(days.map((day, i) => [day, Number(scores[i] ?? 0)]));
}

// Every event's views on one day, for the nightly flush.
export async function viewsOnDay(day: string): Promise<[eventId: string, views: number][]> {
  const flat = await getRedis().zrange<(string | number)[]>(`ct:views:${day}`, 0, -1, { withScores: true });
  const pairs: [string, number][] = [];
  for (let i = 0; i < flat.length; i += 2) pairs.push([String(flat[i]), Number(flat[i + 1])]);
  return pairs;
}

// Counts at most one view per visitor per event per day. Visitors are identified by a hash of
// their IP and the day, so no raw IP is stored.
export async function recordView(eventId: string, ip: string, now = new Date()) {
  const key = dayKey(now);
  const visitor = createHash("sha256").update(`${key}:${ip}`).digest("base64url").slice(0, 16);
  const redis = getRedis();

  const firstView = await redis.set(`ct:viewed:${eventId}:${visitor}`, 1, { nx: true, ex: 24 * 60 * 60 });
  if (!firstView) return;
  await redis.pipeline().zincrby(key, 1, eventId).expire(key, RETENTION_SECONDS).exec();
}

// Most viewed event ids over the last week, most viewed first.
export async function trendingEventIds(limit: number, now = new Date()): Promise<string[]> {
  const keys = Array.from({ length: TRENDING_DAYS }, (_, i) => dayKey(new Date(now.getTime() - i * DAY_MS)));
  const totals = new Map<string, number>();

  const days = await keys
    .reduce((pipeline, key) => pipeline.zrange(key, 0, -1, { withScores: true }), getRedis().pipeline())
    .exec<(string | number)[][]>();
  for (const day of days) {
    for (let i = 0; i < day.length; i += 2) {
      const id = String(day[i]);
      totals.set(id, (totals.get(id) ?? 0) + Number(day[i + 1]));
    }
  }

  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id]) => id);
}
