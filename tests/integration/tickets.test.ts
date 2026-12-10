import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { events, orders, tickets, users } from "@/db/schema";
import { attachGuestPurchases } from "@/features/tickets/claim";
import { getMyTicket, listMyTickets } from "@/features/tickets/queries";

import { createTicket, createUser } from "../helpers/factories";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;

beforeAll(async () => {
  ({ db } = await createTestDb());
});

// A guest purchase made with `email`, and an account for that email.
async function guestPurchase({ verified }: { verified: boolean }) {
  const email = `guest-${randomUUID().slice(0, 8)}@example.com`;
  const purchase = await createTicket(db);
  await db.update(orders).set({ buyerEmail: email.toUpperCase() }).where(eq(orders.id, purchase.order.id));
  await db.update(tickets).set({ holderEmail: email.toUpperCase() }).where(eq(tickets.id, purchase.ticket.id));
  const user = await createUser(db);
  await db.update(users).set({ email, emailVerified: verified }).where(eq(users.id, user.id));
  return { ...purchase, user };
}

const ticketRow = async (id: string) => (await db.select().from(tickets).where(eq(tickets.id, id)))[0];
const orderRow = async (id: string) => (await db.select().from(orders).where(eq(orders.id, id)))[0];

describe("attachGuestPurchases", () => {
  it("attaches guest orders and tickets to the verified account with that email, ignoring case", async () => {
    const { user, order, ticket } = await guestPurchase({ verified: true });

    await attachGuestPurchases(db, user.id);
    await attachGuestPurchases(db, user.id);

    expect((await orderRow(order.id)).userId).toBe(user.id);
    expect((await ticketRow(ticket.id)).ownerUserId).toBe(user.id);
  });

  it("leaves them alone while the account's email is unverified", async () => {
    const { user, order, ticket } = await guestPurchase({ verified: false });

    await attachGuestPurchases(db, user.id);

    expect((await orderRow(order.id)).userId).toBeNull();
    expect((await ticketRow(ticket.id)).ownerUserId).toBeNull();
  });

  it("never takes tickets another account already owns", async () => {
    const { user, ticket } = await guestPurchase({ verified: true });
    const owner = await createUser(db);
    await db.update(tickets).set({ ownerUserId: owner.id }).where(eq(tickets.id, ticket.id));

    await attachGuestPurchases(db, user.id);

    expect((await ticketRow(ticket.id)).ownerUserId).toBe(owner.id);
  });
});

describe("my tickets", () => {
  it("lists only the user's own tickets, split into upcoming and past", async () => {
    const user = await createUser(db);
    const upcoming = await createTicket(db);
    const past = await createTicket(db);
    const someoneElses = await createTicket(db);
    await db.update(tickets).set({ ownerUserId: user.id }).where(eq(tickets.id, upcoming.ticket.id));
    await db.update(tickets).set({ ownerUserId: user.id }).where(eq(tickets.id, past.ticket.id));
    await db
      .update(events)
      .set({ startsAt: new Date("2025-01-01T18:00:00Z"), endsAt: new Date("2025-01-01T22:00:00Z") })
      .where(eq(events.id, past.event.id));
    const now = new Date("2026-12-10T12:00:00Z");

    const upcomingGroups = await listMyTickets(db, user.id, "upcoming", now);
    const pastGroups = await listMyTickets(db, user.id, "past", now);

    expect(upcomingGroups.map((g) => g.event.id)).toEqual([upcoming.event.id]);
    expect(upcomingGroups[0].tickets.map((t) => t.id)).toEqual([upcoming.ticket.id]);
    expect(pastGroups.map((g) => g.event.id)).toEqual([past.event.id]);
    expect(await getMyTicket(db, user.id, upcoming.ticket.id)).toMatchObject({ id: upcoming.ticket.id, tierName: "Regular" });
    expect(await getMyTicket(db, user.id, someoneElses.ticket.id)).toBeNull();
  });
});
