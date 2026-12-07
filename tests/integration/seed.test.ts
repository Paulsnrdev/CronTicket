import { count, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { categories, events, ticketTiers, users } from "@/db/schema";
import { CATEGORIES, seed } from "@/db/seed";

import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;

beforeAll(async () => {
  ({ db } = await createTestDb());
});

const total = async (table: typeof categories | typeof events | typeof ticketTiers | typeof users) =>
  (await db.select({ n: count() }).from(table))[0].n;

describe("seed", () => {
  it("creates upcoming published events with tiers, and can be re-run", async () => {
    const now = new Date("2026-12-01T09:00:00Z");
    await seed(db, now);
    const firstRun = {
      categories: await total(categories),
      events: await total(events),
      tiers: await total(ticketTiers),
      users: await total(users),
    };

    await seed(db, now);

    expect(firstRun.categories).toBe(CATEGORIES.length);
    expect(firstRun.events).toBe(18);
    expect({
      categories: await total(categories),
      events: await total(events),
      tiers: await total(ticketTiers),
      users: await total(users),
    }).toEqual(firstRun);

    // One past event (for organizer history) and one cancelled; the rest are upcoming.
    const published = await db.select().from(events).where(eq(events.status, "published"));
    expect(published).toHaveLength(17);
    expect(published.filter((e) => e.startsAt <= now).map((e) => e.slug)).toEqual(["lagos-book-fair"]);
  });
});
