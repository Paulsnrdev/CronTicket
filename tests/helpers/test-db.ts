import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import * as schema from "@/db/schema";

// A fresh in-process Postgres with every real migration applied.
export async function createTestDb() {
  const client = new PGlite({ extensions: { pg_trgm } });
  const db = drizzle({ client, schema, casing: "snake_case" });
  await migrate(db, { migrationsFolder: "./drizzle" });
  return { db, client };
}

export type TestDb = Awaited<ReturnType<typeof createTestDb>>["db"];

// Drizzle wraps driver errors; the constraint name lives on the cause.
export async function expectDbError(query: PromiseLike<unknown>, pattern: RegExp) {
  try {
    await query;
  } catch (error) {
    const err = error as Error & { cause?: Error };
    const text = `${err.message} ${err.cause?.message ?? ""}`;
    if (!pattern.test(text)) throw new Error(`Expected ${pattern}, got: ${text}`);
    return;
  }
  throw new Error(`Expected query to fail with ${pattern}, but it succeeded`);
}
