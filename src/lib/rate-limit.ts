import "server-only";

import { Ratelimit, type Duration } from "@upstash/ratelimit";
import { headers } from "next/headers";

import { getRedis } from "@/lib/redis";

const limiters = new Map<string, Ratelimit>();

// Sliding-window limit in Redis, shared by every server instance. Returns false when over the limit.
// Auth endpoints use Better Auth's own limiter (server/auth.ts); this covers everything else.
export async function rateLimit(name: string, key: string, limit: number, window: Duration): Promise<boolean> {
  const id = `${name}:${limit}:${window}`;
  let limiter = limiters.get(id);
  if (!limiter) {
    limiter = new Ratelimit({
      redis: getRedis(),
      limiter: Ratelimit.slidingWindow(limit, window),
      prefix: `ct:rl:${name}`,
    });
    limiters.set(id, limiter);
  }
  const { success } = await limiter.limit(key);
  return success;
}

// The caller's IP as reported by the hosting proxy (Vercel sets x-forwarded-for). Only a
// rate-limit key: never trust it for anything else.
export async function clientIp(): Promise<string> {
  const requestHeaders = await headers();
  return requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() || requestHeaders.get("x-real-ip") || "unknown";
}
