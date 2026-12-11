import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { checkIns, events, eventStaff, tickets, users } from "@/db/schema";
import { checkIn, checkInStats, listScannableEvents, scannableEvent } from "@/features/scanner/check-in";
import { signTicketToken } from "@/lib/ticket-token";

import { createTicket, createUser } from "../helpers/factories";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
const secret = "k".repeat(32);
// The factory's events run on 14 March 2027 from 19:00 Lagos time.
const doorsOpen = new Date("2027-03-14T18:30:00Z");

beforeAll(async () => {
  ({ db } = await createTestDb());
});

async function setup() {
  const fixture = await createTicket(db);
  const [owner] = await db.select().from(users).where(eq(users.id, fixture.organizer.userId));
  const qr = signTicketToken(fixture.ticket.id, fixture.ticket.tokenVersion, secret);
  return { ...fixture, owner, qr };
}

const attempts = (ticketId: string) => db.select().from(checkIns).where(eq(checkIns.ticketId, ticketId));

describe("checking a ticket in", () => {
  it("admits a ticket once, then reports when and by whom it was used", async () => {
    const { event, ticket, owner, qr } = await setup();

    const first = await checkIn(db, secret, owner, event.id, { method: "qr", token: qr }, doorsOpen);
    expect(first).toMatchObject({ result: "admitted", ticket: { holderName: ticket.holderName, code: ticket.code }, checkedInAt: doorsOpen });

    const later = new Date(doorsOpen.getTime() + 60_000);
    const second = await checkIn(db, secret, owner, event.id, { method: "manual", code: ticket.code }, later);
    expect(second).toMatchObject({ result: "already_used", checkedInAt: doorsOpen, checkedInBy: owner.name });

    expect((await attempts(ticket.id)).map((a) => [a.result, a.method, a.scannedBy])).toEqual([
      ["admitted", "qr", owner.id],
      ["already_used", "manual", owner.id],
    ]);
  });

  it("admits exactly once when two gates scan the same ticket at the same moment", async () => {
    const { event, ticket, owner, qr } = await setup();
    const gate = await createUser(db);
    await db.insert(eventStaff).values({ eventId: event.id, userId: gate.id });

    const results = await Promise.all([
      checkIn(db, secret, owner, event.id, { method: "qr", token: qr }, doorsOpen),
      checkIn(db, secret, gate, event.id, { method: "qr", token: qr }, doorsOpen),
      checkIn(db, secret, gate, event.id, { method: "manual", code: ticket.code }, doorsOpen),
    ]);
    expect(results.filter((r) => r.result === "admitted")).toHaveLength(1);
    expect(results.filter((r) => r.result === "already_used")).toHaveLength(2);
    expect((await attempts(ticket.id)).filter((a) => a.result === "admitted")).toHaveLength(1);
  });

  it("refuses a ticket for another event and says which", async () => {
    const mine = await setup();
    const theirs = await setup();
    const result = await checkIn(db, secret, mine.owner, mine.event.id, { method: "qr", token: theirs.qr }, doorsOpen);
    expect(result).toEqual({ result: "wrong_event", eventTitle: theirs.event.title });

    // Not checked in anywhere.
    const [ticket] = await db.select().from(tickets).where(eq(tickets.id, theirs.ticket.id));
    expect(ticket.checkedInAt).toBeNull();
    expect(await attempts(theirs.ticket.id)).toMatchObject([{ result: "wrong_event", eventId: mine.event.id }]);
  });

  it("refuses a replaced QR code (a transferred ticket) and a tampered or foreign one", async () => {
    const { event, ticket, owner, qr } = await setup();
    await db.update(tickets).set({ tokenVersion: 2 }).where(eq(tickets.id, ticket.id));

    expect(await checkIn(db, secret, owner, event.id, { method: "qr", token: qr }, doorsOpen)).toMatchObject({ result: "invalid" });
    const forged = signTicketToken(ticket.id, 2, "x".repeat(32));
    expect(await checkIn(db, secret, owner, event.id, { method: "qr", token: forged }, doorsOpen)).toMatchObject({ result: "invalid" });
    expect(await checkIn(db, secret, owner, event.id, { method: "qr", token: "https://example.com" }, doorsOpen)).toMatchObject({
      result: "invalid",
    });

    // The current QR still works.
    const current = signTicketToken(ticket.id, 2, secret);
    expect(await checkIn(db, secret, owner, event.id, { method: "qr", token: current }, doorsOpen)).toMatchObject({ result: "admitted" });
  });

  it("accepts a typed code in any case, with spaces or dashes, and refuses an unknown one", async () => {
    const { event, ticket, owner } = await setup();
    const typed = `${ticket.code.slice(0, 4).toLowerCase()} -${ticket.code.slice(4)}`;
    expect(await checkIn(db, secret, owner, event.id, { method: "manual", code: typed }, doorsOpen)).toMatchObject({ result: "admitted" });
    expect(await checkIn(db, secret, owner, event.id, { method: "manual", code: "NOPE2345" }, doorsOpen)).toMatchObject({ result: "invalid" });
  });

  it("refuses a refunded or cancelled ticket", async () => {
    const refunded = await setup();
    await db.update(tickets).set({ status: "refunded" }).where(eq(tickets.id, refunded.ticket.id));
    expect(await checkIn(db, secret, refunded.owner, refunded.event.id, { method: "qr", token: refunded.qr }, doorsOpen)).toMatchObject({
      result: "cancelled",
      reason: "This ticket was refunded.",
    });

    const cancelled = await setup();
    await db.update(tickets).set({ status: "cancelled" }).where(eq(tickets.id, cancelled.ticket.id));
    expect(await checkIn(db, secret, cancelled.owner, cancelled.event.id, { method: "qr", token: cancelled.qr }, doorsOpen)).toMatchObject({
      result: "cancelled",
      reason: "This ticket was cancelled.",
    });
  });

  it("counts valid tickets and those checked in", async () => {
    const { event, owner, qr } = await setup();
    expect(await checkInStats(db, event.id)).toEqual({ total: 1, checkedIn: 0 });
    await checkIn(db, secret, owner, event.id, { method: "qr", token: qr }, doorsOpen);
    expect(await checkInStats(db, event.id)).toEqual({ total: 1, checkedIn: 1 });
  });
});

describe("who may scan", () => {
  it("allows the organizer, an assigned scanner and an admin; not a stranger or a removed scanner", async () => {
    const { event, owner } = await setup();
    const scanner = await createUser(db);
    const stranger = await createUser(db);
    const admin = await createUser(db);
    await db.insert(eventStaff).values({ eventId: event.id, userId: scanner.id });

    expect(await scannableEvent(db, { id: owner.id, role: "organizer" }, event.id)).toMatchObject({ id: event.id });
    expect(await scannableEvent(db, { id: scanner.id, role: "attendee" }, event.id)).toMatchObject({ id: event.id });
    expect(await scannableEvent(db, { id: admin.id, role: "admin" }, event.id)).toMatchObject({ id: event.id });
    expect(await scannableEvent(db, { id: stranger.id, role: "attendee" }, event.id)).toBeNull();

    // Another organizer's event is off limits to this one.
    const other = await setup();
    expect(await scannableEvent(db, { id: owner.id, role: "organizer" }, other.event.id)).toBeNull();

    await db.delete(eventStaff).where(eq(eventStaff.userId, scanner.id));
    expect(await scannableEvent(db, { id: scanner.id, role: "attendee" }, event.id)).toBeNull();
  });

  it("lists published events the user organizes or scans for, until a day after they end", async () => {
    const { event, owner } = await setup();
    const scanner = await createUser(db);
    await db.insert(eventStaff).values({ eventId: event.id, userId: scanner.id });

    // Drafts aren't listed.
    expect(await listScannableEvents(db, scanner.id, doorsOpen)).toEqual([]);
    await db.update(events).set({ status: "published" }).where(eq(events.id, event.id));

    expect(await listScannableEvents(db, scanner.id, doorsOpen)).toMatchObject([{ id: event.id, isOrganizer: false }]);
    expect(await listScannableEvents(db, owner.id, doorsOpen)).toMatchObject([{ id: event.id, isOrganizer: true }]);
    const twoDaysOn = new Date(event.endsAt.getTime() + 2 * 24 * 60 * 60 * 1000);
    expect(await listScannableEvents(db, scanner.id, twoDaysOn)).toEqual([]);
  });
});
