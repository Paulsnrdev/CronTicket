import { existsSync } from "node:fs";

import { Redis } from "@upstash/redis";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { events, orders, ticketTiers, users } from "@/db/schema";
import { resendUnsentConfirmations } from "@/features/orders/confirmation";
import { sendEventReminders } from "@/features/orders/reminders";
import { reserveHold } from "@/features/reservations/inventory";
import { reconcileInventory } from "@/features/reservations/reconcile";
import type { EmailMessage } from "@/lib/email/templates";

import { createEvent, createTicket, createTier, createUser } from "../helpers/factories";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
const HOUR = 60 * 60_000;
const SECRET = "s".repeat(32);

beforeAll(async () => {
  ({ db } = await createTestDb());
});

function mailbox() {
  const sent: EmailMessage[] = [];
  return { sent, send: async (message: EmailMessage) => void sent.push(message) };
}

describe("resendUnsentConfirmations", () => {
  const deps = (send: (message: EmailMessage) => Promise<void>) => ({
    send,
    renderPdf: async () => Buffer.from("pdf"),
    appUrl: "https://cronticket.test",
    orderSecret: SECRET,
    ticketSecret: "t".repeat(32),
  });

  async function paidOrder(paidAgo: number, now: Date) {
    const { order } = await createTicket(db);
    await db.update(orders).set({ paidAt: new Date(now.getTime() - paidAgo) }).where(eq(orders.id, order.id));
    return order;
  }

  it("emails paid orders whose confirmation never went, once", async () => {
    const now = new Date();
    const order = await paidOrder(HOUR, now);
    const box = mailbox();

    await resendUnsentConfirmations(db, deps(box.send), now);
    await resendUnsentConfirmations(db, deps(box.send), now);

    expect(box.sent.filter((message) => message.subject.includes("Your tickets"))).toHaveLength(1);
    const [row] = await db.select({ sentAt: orders.confirmationSentAt }).from(orders).where(eq(orders.id, order.id));
    expect(row.sentAt).not.toBeNull();
  });

  it("leaves fresh orders to their first send, and orders older than a week alone", async () => {
    const now = new Date(Date.now() + 30 * 24 * HOUR);
    const fresh = await paidOrder(5 * 60_000, now);
    const old = await paidOrder(8 * 24 * HOUR, now);
    const box = mailbox();

    await resendUnsentConfirmations(db, deps(box.send), now);

    const rows = await db.select({ id: orders.id, sentAt: orders.confirmationSentAt }).from(orders);
    expect(rows.find((row) => row.id === fresh.id)?.sentAt).toBeNull();
    expect(rows.find((row) => row.id === old.id)?.sentAt).toBeNull();
    expect(box.sent).toHaveLength(0);
  });

  it("frees the order to try again when the send fails", async () => {
    const now = new Date(Date.now() + 60 * 24 * HOUR);
    const order = await paidOrder(HOUR, now);
    const failing = async () => {
      throw new Error("Resend is down");
    };

    await resendUnsentConfirmations(db, deps(failing), now);

    const [row] = await db.select({ sentAt: orders.confirmationSentAt }).from(orders).where(eq(orders.id, order.id));
    expect(row.sentAt).toBeNull();
  });
});

describe("sendEventReminders", () => {
  // createEvent's events start at 2027-03-14 18:00 UTC.
  const startsAt = new Date("2027-03-14T18:00:00Z");
  const dayBefore = new Date(startsAt.getTime() - 24 * HOUR);

  async function paidTicket(published = true) {
    const made = await createTicket(db);
    if (published) await db.update(events).set({ status: "published" }).where(eq(events.id, made.event.id));
    return made;
  }

  const deps = (send: (message: EmailMessage) => Promise<void>) => ({ send, appUrl: "https://cronticket.test", orderSecret: SECRET });

  it("reminds each buyer once, the day before", async () => {
    const { order } = await paidTicket();
    const box = mailbox();

    await sendEventReminders(db, deps(box.send), dayBefore);
    await sendEventReminders(db, deps(box.send), new Date(dayBefore.getTime() + HOUR));

    const mine = box.sent.filter((message) => message.html.includes(order.reference));
    expect(mine).toHaveLength(1);
    expect(mine[0].subject).toBe("Reminder: Afrobeats Night Live");
  });

  it("waits until the event is within a day and a half, and skips events that aren't live", async () => {
    const { order } = await paidTicket();
    const { order: unpublished } = await paidTicket(false);
    const box = mailbox();

    await sendEventReminders(db, deps(box.send), new Date(startsAt.getTime() - 48 * HOUR));
    expect(box.sent.filter((message) => message.html.includes(order.reference))).toHaveLength(0);

    await sendEventReminders(db, deps(box.send), dayBefore);
    expect(box.sent.filter((message) => message.html.includes(unpublished.reference))).toHaveLength(0);
  });

  it("respects an account holder who turned reminders off", async () => {
    const user = await createUser(db);
    await db.update(users).set({ notificationPrefs: { email: { marketing: false, reminders: false }, inApp: true } }).where(eq(users.id, user.id));
    const { order } = await paidTicket();
    await db.update(orders).set({ userId: user.id }).where(eq(orders.id, order.id));
    const box = mailbox();

    await sendEventReminders(db, deps(box.send), dayBefore);

    expect(box.sent.filter((message) => message.html.includes(order.reference))).toHaveLength(0);
  });

  it("frees the order for the next run when the send fails", async () => {
    const { order } = await paidTicket();
    const failing = async () => {
      throw new Error("Resend is down");
    };

    await sendEventReminders(db, deps(failing), dayBefore);

    const [row] = await db.select({ sentAt: orders.reminderSentAt }).from(orders).where(eq(orders.id, order.id));
    expect(row.sentAt).toBeNull();
  });
});

// The counters are Lua scripts, so this needs the real Upstash database from .env.local, like the
// reservation tests; keys belong to throwaway event ids and are deleted afterwards.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const url = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;

describe.skipIf(!url || !token)("reconcileInventory (Upstash Redis)", () => {
  let redis: Redis;
  const eventIds: string[] = [];
  // An hour after the rows below were written, so none of them counts as a sale in progress.
  const now = new Date(Date.now() + HOUR);
  const counter = (eventId: string, tierId: string) => `ct:{evt:${eventId}}:avail:${tierId}`;

  beforeAll(() => {
    redis = new Redis({ url: url ?? "", token: token ?? "" });
  });

  afterAll(async () => {
    for (const eventId of eventIds) {
      const keys = await redis.keys(`ct:{evt:${eventId}}:*`);
      if (keys.length > 0) await redis.del(...keys);
    }
  });

  async function liveTier(quantity: number) {
    const { event } = await createEvent(db);
    await db.update(events).set({ status: "published" }).where(eq(events.id, event.id));
    const tier = await createTier(db, event.id, quantity);
    eventIds.push(event.id);
    return { eventId: event.id, tierId: tier.id };
  }

  it("lowers a counter that shows tickets Postgres has already sold", async () => {
    const ids = await liveTier(100);
    await db.update(ticketTiers).set({ soldCount: 30, updatedAt: new Date(Date.now() - HOUR) }).where(eq(ticketTiers.id, ids.tierId));
    await redis.set(counter(ids.eventId, ids.tierId), 100);

    await reconcileInventory(db, redis, now);

    expect(Number(await redis.get(counter(ids.eventId, ids.tierId)))).toBe(70);
  });

  it("keeps tickets in live holds held", async () => {
    const ids = await liveTier(50);
    await reserveHold(redis, { eventId: ids.eventId, id: crypto.randomUUID(), items: [{ tierId: ids.tierId, quantity: 4 }], expiresAt: new Date(now.getTime() + HOUR), initial: new Map([[ids.tierId, 50]]) }, now);
    await redis.set(counter(ids.eventId, ids.tierId), 50);

    await reconcileInventory(db, redis, now);

    expect(Number(await redis.get(counter(ids.eventId, ids.tierId)))).toBe(46);
  });

  it("skips an event with a sale in the last 15 minutes, and leaves missing counters missing", async () => {
    const busy = await liveTier(100);
    await redis.set(counter(busy.eventId, busy.tierId), 100);
    await db.update(ticketTiers).set({ soldCount: 10, updatedAt: new Date(now.getTime() - 60_000) }).where(eq(ticketTiers.id, busy.tierId));
    const untouched = await liveTier(100);

    await reconcileInventory(db, redis, now);

    expect(Number(await redis.get(counter(busy.eventId, busy.tierId)))).toBe(100);
    expect(await redis.get(counter(untouched.eventId, untouched.tierId))).toBeNull();
  });
});
