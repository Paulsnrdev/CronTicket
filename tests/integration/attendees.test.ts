import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { auditLogs, events, ledgerEntries, orders, payments, ticketTiers, tickets, users } from "@/db/schema";
import { issueComplimentaryTickets } from "@/features/attendees/complimentary";
import { attendeeSummary, listAttendees } from "@/features/attendees/queries";
import { attendeeFiltersSchema, readAttendeeFilters } from "@/features/attendees/schemas";
import { sendOrderConfirmation } from "@/features/orders/confirmation";
import type { AdjustResult } from "@/features/reservations/inventory";
import type { EmailMessage } from "@/lib/email/templates";

import { createEvent, createOrganizer, createTicket, createTier, createUser } from "../helpers/factories";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
// The factory's events run on 14 March 2027.
const now = new Date("2026-12-10T12:00:00Z");

beforeAll(async () => {
  ({ db } = await createTestDb());
});

function fakeStock(result: AdjustResult = "ok") {
  const calls: number[] = [];
  return { calls, adjust: async (_eventId: string, _tierId: string, delta: number) => (calls.push(delta), result), orderSecret: "s".repeat(32) };
}

async function liveEvent(quantity = 10) {
  const { event, organizer } = await createEvent(db);
  await db.update(events).set({ status: "published" }).where(eq(events.id, event.id));
  const tier = await createTier(db, event.id, quantity);
  return { event, organizer, tier };
}

const errorOf = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: { code?: string; fields?: Record<string, string[]> }) => ({ code: error.code, fields: Object.keys(error.fields ?? {}) }),
  );

const guest = { name: "Chioma Eze", email: "chioma@example.com" };

describe("complimentary tickets", () => {
  it("issues a free order from the type's stock, with no payment, fees or money owed", async () => {
    const { event, organizer, tier } = await liveEvent();
    const stock = fakeStock();
    const { orderId } = await issueComplimentaryTickets(db, stock, organizer.userId, organizer.id, event.id, { tierId: tier.id, quantity: 2, ...guest }, now);

    expect(stock.calls).toEqual([-2]);
    const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
    expect(order).toMatchObject({ isComplimentary: true, status: "paid", subtotalMinor: 0, totalMinor: 0, commissionMinor: 0, buyerEmail: guest.email, userId: null });
    const issued = await db.select().from(tickets).where(eq(tickets.eventId, event.id));
    expect(issued.map((t) => [t.holderName, t.holderEmail])).toEqual([
      [guest.name, guest.email],
      [guest.name, guest.email],
    ]);
    expect((await db.select().from(ticketTiers).where(eq(ticketTiers.id, tier.id)))[0].soldCount).toBe(2);
    expect(await db.select().from(ledgerEntries).where(eq(ledgerEntries.orderId, orderId))).toEqual([]);
    expect(await db.select().from(payments).where(eq(payments.orderId, orderId))).toEqual([]);
    expect((await db.select().from(auditLogs).where(eq(auditLogs.targetId, orderId)))[0]).toMatchObject({
      actorId: organizer.userId,
      action: "tickets.complimentary_issued",
    });

    // The email says where they came from.
    const sent: EmailMessage[] = [];
    const deps = { send: async (m: EmailMessage) => void sent.push(m), renderPdf: async () => Buffer.from("%PDF-"), appUrl: "https://cronticket.test", orderSecret: "s".repeat(32), ticketSecret: "t".repeat(32) };
    await sendOrderConfirmation(db, deps, orderId, now);
    expect(sent[0].to).toBe(guest.email);
    expect(sent[0].text).toContain("Complimentary, from the organizer");
  });

  it("puts them straight into the account of a verified user with that email", async () => {
    const { event, organizer, tier } = await liveEvent();
    const user = await createUser(db);
    await db.update(users).set({ emailVerified: true }).where(eq(users.id, user.id));
    const { orderId } = await issueComplimentaryTickets(db, fakeStock(), organizer.userId, organizer.id, event.id, { tierId: tier.id, quantity: 1, name: user.name, email: user.email }, now);
    expect((await db.select().from(orders).where(eq(orders.id, orderId)))[0].userId).toBe(user.id);
    expect((await db.select().from(tickets).where(eq(tickets.eventId, event.id)))[0].ownerUserId).toBe(user.id);
  });

  it("can't oversell: refuses when the counter or Postgres says there aren't enough, and puts the counter back", async () => {
    const { event, organizer, tier } = await liveEvent(3);
    const input = { tierId: tier.id, quantity: 2, ...guest };

    expect(await errorOf(issueComplimentaryTickets(db, fakeStock("short"), organizer.userId, organizer.id, event.id, input, now))).toEqual({ code: "CONFLICT", fields: ["quantity"] });

    // The counter allowed it but Postgres has already sold them: the counter is given back.
    await db.update(ticketTiers).set({ soldCount: 2 }).where(eq(ticketTiers.id, tier.id));
    const stock = fakeStock("ok");
    expect((await errorOf(issueComplimentaryTickets(db, stock, organizer.userId, organizer.id, event.id, input, now)))?.code).toBe("CONFLICT");
    expect(stock.calls).toEqual([-2, 2]);

    // No counter in Redis: Postgres decides, nothing to give back.
    const absent = fakeStock("absent");
    expect((await errorOf(issueComplimentaryTickets(db, absent, organizer.userId, organizer.id, event.id, input, now)))?.code).toBe("CONFLICT");
    expect(absent.calls).toEqual([-2]);
    await issueComplimentaryTickets(db, absent, organizer.userId, organizer.id, event.id, { ...input, quantity: 1 }, now);

    expect(await db.select().from(orders).where(eq(orders.eventId, event.id))).toHaveLength(1);
  });

  it("only for the organizer's own live event and its own ticket types", async () => {
    const { event, organizer, tier } = await liveEvent();
    const input = { tierId: tier.id, quantity: 1, ...guest };
    const other = await createOrganizer(db);
    expect((await errorOf(issueComplimentaryTickets(db, fakeStock(), other.userId, other.id, event.id, input, now)))?.code).toBe("NOT_FOUND");

    const elsewhere = await liveEvent();
    expect(await errorOf(issueComplimentaryTickets(db, fakeStock(), organizer.userId, organizer.id, event.id, { ...input, tierId: elsewhere.tier.id }, now))).toEqual({
      code: "VALIDATION_ERROR",
      fields: ["tierId"],
    });

    await db.update(events).set({ status: "draft" }).where(eq(events.id, event.id));
    expect((await errorOf(issueComplimentaryTickets(db, fakeStock(), organizer.userId, organizer.id, event.id, input, now)))?.code).toBe("CONFLICT");
    const later = new Date("2027-03-15T12:00:00Z");
    await db.update(events).set({ status: "published" }).where(eq(events.id, event.id));
    expect((await errorOf(issueComplimentaryTickets(db, fakeStock(), organizer.userId, organizer.id, event.id, input, later)))?.code).toBe("CONFLICT");
  });
});

describe("the attendee list", () => {
  const filters = (overrides: Record<string, string> = {}) => readAttendeeFilters(overrides);

  it("searches and filters the organizer's own attendees", async () => {
    // One bought ticket (Tunde Bakare), then two complimentary ones on the same event.
    const { event, organizer, ticket, order, tier } = await createTicket(db);
    await db.update(events).set({ status: "published" }).where(eq(events.id, event.id));
    await issueComplimentaryTickets(db, fakeStock(), organizer.userId, organizer.id, event.id, { tierId: tier.id, quantity: 2, ...guest }, now);
    const names = async (overrides: Record<string, string> = {}) =>
      (await listAttendees(db, organizer.id, event.id, filters(overrides))).rows.map((row) => row.holderName).sort();

    expect(await names()).toEqual([guest.name, guest.name, "Tunde Bakare"]);
    expect(await names({ q: "tunde" })).toEqual(["Tunde Bakare"]);
    expect(await names({ q: ticket.code.toLowerCase() })).toEqual(["Tunde Bakare"]);
    expect(await names({ q: order.reference })).toEqual(["Tunde Bakare"]);
    // A wildcard is searched for literally.
    expect(await names({ q: "%" })).toEqual([]);
    expect(await names({ kind: "complimentary" })).toEqual([guest.name, guest.name]);
    expect(await names({ kind: "paid" })).toEqual(["Tunde Bakare"]);

    await db.update(tickets).set({ checkedInAt: now }).where(eq(tickets.id, ticket.id));
    expect(await names({ show: "checked_in" })).toEqual(["Tunde Bakare"]);
    expect(await names({ show: "waiting" })).toEqual([guest.name, guest.name]);
    await db.update(tickets).set({ status: "refunded" }).where(eq(tickets.id, ticket.id));
    expect(await names({ show: "void" })).toEqual(["Tunde Bakare"]);

    expect(await attendeeSummary(db, organizer.id, event.id)).toEqual([{ tierId: tier.id, name: "Regular", tickets: 2, checkedIn: 0, complimentary: 2 }]);

    const other = await createOrganizer(db);
    expect((await listAttendees(db, other.id, event.id, filters())).rows).toEqual([]);
    expect(await attendeeSummary(db, other.id, event.id)).toEqual([]);
  });

  it("reads bad filters from the URL as the defaults", () => {
    expect(readAttendeeFilters({ tier: "nope", show: "everything", kind: ["paid", "all"], page: "-3", q: "  ada " })).toEqual({
      q: "ada",
      tier: undefined,
      show: "valid",
      kind: "paid",
      page: 1,
    });
    expect(attendeeFiltersSchema.parse({}).page).toBe(1);
  });
});
