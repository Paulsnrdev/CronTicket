import { loadEnvConfig } from "@next/env";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import * as schema from "../src/db/schema";
import { seed } from "../src/db/seed";

loadEnvConfig(process.cwd());

const url = process.env.DIRECT_DATABASE_URL;
if (!url) {
  console.error("DIRECT_DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
  process.exit(1);
}

const client = postgres(url, { max: 1 });

try {
  await seed(drizzle({ client, schema, casing: "snake_case" }));
  console.log("Seed complete.");
} finally {
  await client.end();
}
