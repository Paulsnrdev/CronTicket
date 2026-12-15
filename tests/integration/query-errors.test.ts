import { inspect } from "node:util";

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { sessions } from "@/db/schema";
import { redact } from "@/lib/logger";

import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;

beforeAll(async () => {
  ({ db } = await createTestDb());
});

// patches/drizzle-orm@0.45.4.patch: a failed query's values (here a session token) must not reach
// the logs through the error's message or through anything that prints the error.
describe("a failed query's error", () => {
  it("names the query but not its values", async () => {
    const token = "secret-session-token-1234";
    // Fails on purpose (no such column), the way a timeout would: Postgres doesn't repeat the value.
    const error = await db
      .select()
      .from(sessions)
      .where(sql`missing_column = ${token}`)
      .then(() => null, (caught: unknown) => caught);

    expect(error).toBeInstanceOf(Error);
    // The driver's own error (the cause) is left out: PGlite repeats the values there, while
    // postgres-js, used in production, hides them unless its debug option is on.
    const own = Object.fromEntries(Object.entries(error as object).filter(([key]) => key !== "cause"));
    const printed = [String(error), inspect(own), JSON.stringify(redact({ error }))].join("\n");
    expect(printed).toContain("Failed query");
    expect(printed).not.toContain(token);
    expect(Object.keys(error as object)).not.toContain("params");
  });
});
