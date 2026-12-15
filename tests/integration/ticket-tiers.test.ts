import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { bookingReservations, events, ticketTiers } from "@/db/schema";
import type { AdjustResult } from "@/features/reservations/inventory";
import { listEventTiers } from "@/features/ticket-tiers/queries";
import { tierListSchema, tierSchema, type TierInput } from "@/features/ticket-tiers/schemas";
import { createTiers, deleteTier, updateTier } from "@/features/ticket-tiers/service";

import { createEvent, createOrganizer } from "../helpers/factories";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;

beforeAll(async () => {
  ({ db } = await createTestDb());
});

// The factory's events run 14 March 2027, 7pm to midnight Lagos time.
const rawInput = (overrides: Partial<TierInput> = {}): TierInput => ({
    name: "VIP",
    description: "",
    price: "25000",
    quantity: "100",
    ticketsPerUnit: "1",
    minPerOrder: "1",
    maxPerOrder: "10",
    salesStartDate: "",
    salesStartTime: "",
    salesEndDate: "",
    salesEndTime: "",
    visibility: "public",
    presaleCode: "",
    isTransferable: true,
    ...overrides,
  });
const input = (overrides: Partial<TierInput> = {}) => tierSchema.parse(rawInput(overrides));

const errorOf = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: { code?: string; fields?: Record<string, string[]> }) => ({ code: error.code, fields: Object.keys(error.fields ?? {}) }),
  );

// Records what the Redis counter would have been asked to do.
function fakeStock(result: AdjustResult = "ok") {
  const calls: number[] = [];
  return { calls, adjust: async (_eventId: string, _tierId: string, delta: number) => (calls.push(delta), result) };
}

async function tierOf(eventId: string) {
  const [tier] = await db.select().from(ticketTiers).where(eq(ticketTiers.eventId, eventId));
  return tier;
}

describe("adding a ticket type", () => {
  it("stores the price in kobo and the sales window on the event's clock", async () => {
    const { event, organizer } = await createEvent(db);
    await createTiers(db, organizer.id, event.id, [input({ salesStartDate: "2027-01-01", salesStartTime: "09:00", salesEndDate: "2027-03-14", salesEndTime: "18:00" })]);
    await createTiers(db, organizer.id, event.id, [input({ name: "Table for 10", ticketsPerUnit: "10" })]);

    const tiers = await listEventTiers(db, organizer.id, event.id);
    expect(tiers.map((t) => t.name)).toEqual(["VIP", "Table for 10"]);
    expect(tiers[0]).toMatchObject({
      priceMinor: 2_500_000,
      salesStartAt: new Date("2027-01-01T08:00:00Z"),
      salesEndAt: new Date("2027-03-14T17:00:00Z"),
    });
  });

  it("needs a presale code, sales that end by the event, and an event the organizer owns and can change", async () => {
    const { event, organizer } = await createEvent(db);
    expect(await errorOf(createTiers(db, organizer.id, event.id, [input({ visibility: "presale" })]))).toEqual({ code: "VALIDATION_ERROR", fields: ["tiers.0.presaleCode"] });
    expect(await errorOf(createTiers(db, organizer.id, event.id, [input({ salesEndDate: "2027-03-16", salesEndTime: "12:00" })]))).toEqual({
      code: "VALIDATION_ERROR",
      fields: ["tiers.0.salesEndDate"],
    });

    const other = await createOrganizer(db);
    expect((await errorOf(createTiers(db, other.id, event.id, [input()])))?.code).toBe("NOT_FOUND");

    await db.update(events).set({ status: "pending_review" }).where(eq(events.id, event.id));
    expect((await errorOf(createTiers(db, organizer.id, event.id, [input()])))?.code).toBe("CONFLICT");
    expect(await listEventTiers(db, organizer.id, event.id)).toHaveLength(0);
  });
});

describe("adding several ticket types at once", () => {
  it("saves them in the order entered, after the ones already there", async () => {
    const { event, organizer } = await createEvent(db);
    await createTiers(db, organizer.id, event.id, [input({ name: "Early Bird" })]);
    await createTiers(db, organizer.id, event.id, [input({ name: "Regular" }), input({ name: "VIP" }), input({ name: "Table for 5", ticketsPerUnit: "5" })]);

    const tiers = await listEventTiers(db, organizer.id, event.id);
    expect(tiers.map((t) => t.name)).toEqual(["Early Bird", "Regular", "VIP", "Table for 5"]);
  });

  it("saves none when one has a mistake, and names the one at fault", async () => {
    const { event, organizer } = await createEvent(db);
    const failed = createTiers(db, organizer.id, event.id, [input({ name: "Regular" }), input({ name: "VIP", visibility: "presale" })]);
    expect(await errorOf(failed)).toEqual({ code: "VALIDATION_ERROR", fields: ["tiers.1.presaleCode"] });
    expect(await listEventTiers(db, organizer.id, event.id)).toHaveLength(0);
  });

  it("puts form mistakes on the right ticket type", () => {
    const blank = { ...rawInput(), price: "", quantity: "" };
    const parsed = tierListSchema.safeParse({ tiers: [rawInput(), blank] });
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map((issue) => issue.path.join("."))).toEqual(["tiers.1.price", "tiers.1.quantity"]);
    expect(tierListSchema.safeParse({ tiers: [] }).success).toBe(false);
  });
});

describe("changing a ticket type", () => {
  it("fixes the price and group size once tickets have sold, and keeps the quantity above sales", async () => {
    const { event, organizer } = await createEvent(db);
    await createTiers(db, organizer.id, event.id, [input()]);
    const tier = await tierOf(event.id);
    await db.update(ticketTiers).set({ soldCount: 40 }).where(eq(ticketTiers.id, tier.id));
    const stock = fakeStock();

    expect(await errorOf(updateTier(db, stock, organizer.id, tier.id, input({ price: "30000" })))).toEqual({ code: "VALIDATION_ERROR", fields: ["price"] });
    expect(await errorOf(updateTier(db, stock, organizer.id, tier.id, input({ ticketsPerUnit: "2" })))).toEqual({ code: "VALIDATION_ERROR", fields: ["ticketsPerUnit"] });
    expect(await errorOf(updateTier(db, stock, organizer.id, tier.id, input({ quantity: "39" })))).toEqual({ code: "VALIDATION_ERROR", fields: ["quantity"] });

    // Wording and quantity can still change. A draft has no live counter to move.
    await updateTier(db, stock, organizer.id, tier.id, input({ name: "VIP Lounge", quantity: "40" }));
    expect(await tierOf(event.id)).toMatchObject({ name: "VIP Lounge", quantity: 40, priceMinor: 2_500_000 });
    expect(stock.calls).toEqual([]);
  });

  it("moves the live counter by the change, and refuses a cut into tickets in carts", async () => {
    const { event, organizer } = await createEvent(db);
    await createTiers(db, organizer.id, event.id, [input()]);
    await db.update(events).set({ status: "published" }).where(eq(events.id, event.id));
    const tier = await tierOf(event.id);

    const stock = fakeStock();
    expect(await updateTier(db, stock, organizer.id, tier.id, input({ quantity: "150" }))).toEqual({ eventSlug: event.slug, live: true });
    expect(stock.calls).toEqual([50]);

    const short = fakeStock("short");
    expect(await errorOf(updateTier(db, short, organizer.id, tier.id, input({ quantity: "10" })))).toEqual({ code: "VALIDATION_ERROR", fields: ["quantity"] });
    expect((await tierOf(event.id)).quantity).toBe(150);

    // With no counter in Redis, the holds in Postgres decide.
    await db.insert(bookingReservations).values({
      eventId: event.id,
      items: [{ tierId: tier.id, quantity: 5 }],
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      status: "active",
    });
    const absent = fakeStock("absent");
    expect((await errorOf(updateTier(db, absent, organizer.id, tier.id, input({ quantity: "4" }))))?.fields).toEqual(["quantity"]);
    await updateTier(db, absent, organizer.id, tier.id, input({ quantity: "5" }));
    expect((await tierOf(event.id)).quantity).toBe(5);
  });

  it("puts the counter back when the row can't be saved", async () => {
    const { event, organizer } = await createEvent(db);
    await createTiers(db, organizer.id, event.id, [input()]);
    await db.update(events).set({ status: "published" }).where(eq(events.id, event.id));
    const tier = await tierOf(event.id);

    // A write that fails after the counter has moved.
    await db.execute(sql`create function fail_tier_write() returns trigger language plpgsql as 'begin raise exception ''write failed''; end'`);
    await db.execute(
      sql`create trigger fail_tier_write before update on ticket_tiers for each row when (new.name = 'Boom') execute function fail_tier_write()`,
    );
    const stock = fakeStock();
    await expect(updateTier(db, stock, organizer.id, tier.id, input({ name: "Boom", quantity: "120" }))).rejects.toThrow();
    expect(stock.calls).toEqual([20, -20]);
    expect((await tierOf(event.id)).quantity).toBe(100);
    await db.execute(sql`drop trigger fail_tier_write on ticket_tiers`);
    await db.execute(sql`drop function fail_tier_write()`);
  });

  it("keeps the presale code when the form leaves it blank", async () => {
    const { event, organizer } = await createEvent(db);
    await createTiers(db, organizer.id, event.id, [input()]);
    const tier = await tierOf(event.id);
    const stock = fakeStock();

    await updateTier(db, stock, organizer.id, tier.id, input({ visibility: "presale", presaleCode: "EARLY-2027" }));
    const hash = (await tierOf(event.id)).presalePasswordHash;
    expect(hash).toBeTruthy();
    await updateTier(db, stock, organizer.id, tier.id, input({ visibility: "presale", name: "Presale VIP" }));
    expect((await tierOf(event.id)).presalePasswordHash).toBe(hash);
  });
});

describe("deleting a ticket type", () => {
  it("works only when nobody has bought or is holding one", async () => {
    const { event, organizer } = await createEvent(db);
    await createTiers(db, organizer.id, event.id, [input()]);
    const tier = await tierOf(event.id);

    await db.update(ticketTiers).set({ soldCount: 1 }).where(eq(ticketTiers.id, tier.id));
    expect((await errorOf(deleteTier(db, organizer.id, tier.id)))?.code).toBe("CONFLICT");

    await db.update(ticketTiers).set({ soldCount: 0 }).where(eq(ticketTiers.id, tier.id));
    await db.insert(bookingReservations).values({
      eventId: event.id,
      items: [{ tierId: tier.id, quantity: 2 }],
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      status: "active",
    });
    expect((await errorOf(deleteTier(db, organizer.id, tier.id)))?.code).toBe("CONFLICT");

    await db.update(bookingReservations).set({ status: "expired" }).where(eq(bookingReservations.eventId, event.id));
    const other = await createOrganizer(db);
    expect((await errorOf(deleteTier(db, other.id, tier.id)))?.code).toBe("NOT_FOUND");
    await deleteTier(db, organizer.id, tier.id);
    expect(await listEventTiers(db, organizer.id, event.id)).toHaveLength(0);
  });
});
