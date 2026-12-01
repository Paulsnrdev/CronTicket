import { sql } from "drizzle-orm";
import { connection } from "next/server";

import { getDb } from "@/db";
import { jsonOk, withErrorHandling } from "@/lib/api-response";
import { logger } from "@/lib/logger";
import { getRedis } from "@/lib/redis";

type Status = "ok" | "down";

async function probe(name: string, check: () => Promise<unknown>): Promise<Status> {
  try {
    await check();
    return "ok";
  } catch (error) {
    logger.error("Health check failed", { dependency: name, error });
    return "down";
  }
}

// Used by uptime monitoring: 200 when every dependency answers, 503 otherwise.
export const GET = withErrorHandling(async (_request, _context, requestId) => {
  await connection();

  const [database, redis] = await Promise.all([
    probe("database", () => getDb().execute(sql`select 1`)),
    probe("redis", () => getRedis().ping()),
  ]);
  const healthy = database === "ok" && redis === "ok";

  return jsonOk({ database, redis }, requestId, healthy ? 200 : 503);
});
