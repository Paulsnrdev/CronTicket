import "server-only";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { env } from "@/lib/env";

import * as schema from "./schema";

function createDb() {
  // Supabase's transaction pooler doesn't support prepared statements.
  const client = postgres(env().DATABASE_URL, { prepare: false });
  return drizzle({ client, schema, casing: "snake_case" });
}

export type Db = ReturnType<typeof createDb>;

let instance: Db | undefined;

export function getDb(): Db {
  instance ??= createDb();
  return instance;
}
