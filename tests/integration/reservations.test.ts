import { existsSync } from "node:fs";

import { Redis } from "@upstash/redis";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { bookingReservations, events, orders, ticketTiers } from "@/db/schema";
import { adjustAvailable, availableUnits, reserveHold } from "@/features/reservations/inventory";
import { hashPresaleCode } from "@/features/reservations/presale";
import { HOLD_MS, releaseReservation, reserveTickets } from "@/features/reservations/service";

import { createEvent, createTier } from "../helpers/factories";
import { createTestDb, type TestDb } from "../helpers/test-db";

// The holds are Lua scripts, so these tests need a real Redis. There's no local one (no Docker),
// so they use the Upstash database from .env.local, under keys of throwaway event ids that are
// deleted afterwards. CI has no secrets and skips them; run `pnpm test` locally before a release.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const url = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;

let db: TestDb;
let redis: Redis;
const eventIds: string[] = [];
const now = new Date();

async function publishedTier(quantity: number, values: Partial<typeof ticketTiers.$inferInsert> = {}) {
  const { event } = await createEvent(db);
  await db.update(events).set({ status: "published" }).where(eq(events.id, event.id));
  const tier = await createTier(db, event.id, quantity);
  if (Object.keys(values).length > 0) await db.update(ticketTiers).set(values).where(eq(ticketTiers.id, tier.id));
  eventIds.push(event.id);
  return { eventId: event.id, tierId: tier.id };
}

const reserve = (ids: { eventId: string; tierId: string }, quantity: number, at = now, presaleCode?: string) =>
  reserveTickets(db, redis, { eventId: ids.eventId, items: [{ tierId: ids.tierId, quantity }], presaleCode, userId: null }, at);

const errorCode = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: { code?: string }) => error.code,
  );

const left = async (ids: { eventId: string; tierId: string }, at = now) =>
  (await availableUnits(redis, ids.eventId, [ids.tierId], at)).get(ids.tierId);

describe.skipIf(!url || !token)("ticket reservations (Upstash Redis)", () => {
  beforeAll(async () => {
    ({ db } = await createTestDb());
    redis = new Redis({ url, token });
  });

  afterAll(async () => {
    for (const eventId of eventIds) {
      const keys = await redis.keys(`ct:{evt:${eventId}}:*`);
      if (keys.length > 0) await redis.del(...keys);
    }
  });

  it("holds stock and records the reservation", async () => {
    const ids = await publishedTier(5);

    const reservation = await reserve(ids, 2);

    const [row] = await db.select().from(bookingReservations).where(eq(bookingReservations.id, reservation.id));
    expect(row).toMatchObject({ status: "active", items: [{ tierId: ids.tierId, quantity: 2 }] });
    expect(reservation.expiresAt.getTime()).toBe(now.getTime() + HOLD_MS);
    expect(await left(ids)).toBe(3);
  });

  it("refuses more than is left, and changes nothing", async () => {
    const ids = await publishedTier(5);
    await reserve(ids, 4);

    expect(await errorCode(reserve(ids, 2))).toBe("CONFLICT");
    expect(await left(ids)).toBe(1);
  });

  it("takes stock once when the same hold is sent twice (a client retry)", async () => {
    const ids = await publishedTier(5);
    const hold = {
      eventId: ids.eventId,
      id: crypto.randomUUID(),
      items: [{ tierId: ids.tierId, quantity: 2 }],
      expiresAt: new Date(now.getTime() + HOLD_MS),
      initial: new Map([[ids.tierId, 5]]),
    };

    await reserveHold(redis, hold, now);
    await reserveHold(redis, hold, now);

    expect(await left(ids)).toBe(3);
  });

  it("starts the counter from Postgres: quantity minus sold minus active holds", async () => {
    const ids = await publishedTier(10, { soldCount: 3 });
    await db.insert(bookingReservations).values({
      eventId: ids.eventId,
      items: [{ tierId: ids.tierId, quantity: 2 }],
      expiresAt: new Date(now.getTime() + HOLD_MS),
    });

    await reserve(ids, 5);

    expect(await errorCode(reserve(ids, 1))).toBe("CONFLICT");
  });

  it("moves the counter when an organizer changes the quantity, but never below what's held", async () => {
    const ids = await publishedTier(5);
    expect(await adjustAvailable(redis, ids.eventId, ids.tierId, 3)).toBe("absent");
    await reserve(ids, 4);

    expect(await adjustAvailable(redis, ids.eventId, ids.tierId, 10)).toBe("ok");
    expect(await left(ids)).toBe(11);
    expect(await adjustAvailable(redis, ids.eventId, ids.tierId, -12)).toBe("short");
    expect(await left(ids)).toBe(11);
    expect(await adjustAvailable(redis, ids.eventId, ids.tierId, -11)).toBe("ok");
    expect(await left(ids)).toBe(0);
  });

  it("gives stock back once when released", async () => {
    const ids = await publishedTier(5);
    const reservation = await reserve(ids, 3);

    expect(await releaseReservation(db, redis, reservation.id)).toBe(true);
    expect(await releaseReservation(db, redis, reservation.id)).toBe(false);

    expect(await left(ids)).toBe(5);
    const [row] = await db.select().from(bookingReservations).where(eq(bookingReservations.id, reservation.id));
    expect(row.status).toBe("released");
  });

  it("keeps a hold whose order is waiting for payment", async () => {
    const ids = await publishedTier(5);
    const reservation = await reserve(ids, 1);
    await db.insert(orders).values({
      reference: `CT-${reservation.id.slice(0, 6).toUpperCase()}`,
      eventId: ids.eventId,
      reservationId: reservation.id,
      buyerName: "Tunde Bakare",
      buyerEmail: "tunde@example.com",
      buyerPhone: "+2348098765432",
      currency: "NGN",
      subtotalMinor: 1_000_000,
      totalMinor: 1_000_000,
      commissionRateBps: 500,
      accessKeyHash: "test-hash",
    });

    expect(await releaseReservation(db, redis, reservation.id)).toBe(false);
    expect(await left(ids)).toBe(4);
  });

  it("returns expired holds to stock on the next reservation", async () => {
    const ids = await publishedTier(5);
    await reserve(ids, 5);
    const later = new Date(now.getTime() + HOLD_MS + 1);

    await reserve(ids, 5, later);

    expect(await left(ids, later)).toBe(0);
  });

  it("unlocks a presale tier only with its code", async () => {
    const ids = await publishedTier(5, { visibility: "presale", presalePasswordHash: await hashPresaleCode("AFROINSIDER") });

    expect(await errorCode(reserve(ids, 1))).toBe("VALIDATION_ERROR");
    expect(await errorCode(reserve(ids, 1, now, "WRONG"))).toBe("VALIDATION_ERROR");
    expect(await errorCode(reserve(ids, 1, now, "afroinsider"))).toBeNull();
  });

  // Phase 4 exit criterion.
  it("lets exactly 50 of 200 simultaneous buyers hold the last 50 tickets", async () => {
    const ids = await publishedTier(50);

    const results = await Promise.allSettled(Array.from({ length: 200 }, () => reserve(ids, 1)));

    const held = results.filter((r) => r.status === "fulfilled");
    const refused = results.filter((r) => r.status === "rejected" && (r.reason as { code?: string }).code === "CONFLICT");
    expect(held).toHaveLength(50);
    expect(refused).toHaveLength(150);
    expect(await left(ids)).toBe(0);
    const rows = await db
      .select()
      .from(bookingReservations)
      .where(and(eq(bookingReservations.eventId, ids.eventId), eq(bookingReservations.status, "active")));
    expect(rows).toHaveLength(50);
  }, 120_000);
});
