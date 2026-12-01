import "server-only";

import { Redis } from "@upstash/redis";

import { env } from "@/lib/env";

let instance: Redis | undefined;

export function getRedis(): Redis {
  instance ??= new Redis({
    url: env().UPSTASH_REDIS_REST_URL,
    token: env().UPSTASH_REDIS_REST_TOKEN,
  });
  return instance;
}
