import "server-only";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { env } from "@/lib/env";

import * as schema from "./schema";

function createDb() {
  // Supabase's transaction pooler doesn't support prepared statements, and it loses pipelined queries:
  // a query sent before the previous one finished can leave a server connection waiting forever, which
  // hung pages that run queries in parallel. max_pipeline 0 keeps one query in flight per connection;
  // parallel queries spread across the pool instead. 3.4.7 reads max_pipeline but its types omit it,
  // hence the variable rather than an inline object. Unpatched, max_pipeline 0 breaks every transaction
  // (UNSAFE_TRANSACTION): patches/postgres@3.4.7.patch makes sql.begin reserve its connection anyway.
  const options = { prepare: false, max_pipeline: 0 };
  const client = postgres(env().DATABASE_URL, options);
  return drizzle({ client, schema, casing: "snake_case" });
}

export type Db = ReturnType<typeof createDb>;

let instance: Db | undefined;

export function getDb(): Db {
  instance ??= createDb();
  return instance;
}
