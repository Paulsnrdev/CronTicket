import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { auditLogs, checkIns, events, orders, organizerProfiles, sessions, tickets, users } from "@/db/schema";
import type { Auth } from "@/server/auth";

import { createTicket } from "../helpers/factories";
import { createTestAuth, createVerifiedUser } from "../helpers/test-auth";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
let auth: Auth;

beforeAll(async () => {
  ({ db } = await createTestDb());
  ({ auth } = createTestAuth(db));
});

const PASSWORD = "correct-horse-battery";
let count = 0;
const newBuyer = () => createVerifiedUser(auth, db, { email: `buyer-${++count}@example.com`, password: PASSWORD });

const errorOf = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: { message?: string }) => error.message ?? "error",
  );

// A paid order with one ticket owned by the user, for an event that has `ended` or not.
async function ticketFor(userId: string, ended: boolean) {
  const bought = await createTicket(db);
  await db.update(orders).set({ userId }).where(eq(orders.id, bought.order.id));
  await db.update(tickets).set({ ownerUserId: userId }).where(eq(tickets.id, bought.ticket.id));
  if (ended) {
    await db
      .update(events)
      .set({ startsAt: new Date("2026-01-10T19:00:00Z"), endsAt: new Date("2026-01-11T00:00:00Z") })
      .where(eq(events.id, bought.event.id));
  }
  return bought;
}

async function exists(userId: string) {
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId));
  return Boolean(user);
}

describe("deleting your own account", () => {
  it("removes the account and its sessions, and keeps past orders and tickets without it", async () => {
    const { user, headers } = await newBuyer();
    const past = await ticketFor(user.id, true);

    await auth.api.deleteUser({ body: { password: PASSWORD }, headers });

    expect(await exists(user.id)).toBe(false);
    expect(await db.select().from(sessions).where(eq(sessions.userId, user.id))).toHaveLength(0);
    const [order] = await db.select().from(orders).where(eq(orders.id, past.order.id));
    expect(order).toMatchObject({ userId: null, status: "paid", buyerEmail: past.order.buyerEmail });
    const [ticket] = await db.select().from(tickets).where(eq(tickets.id, past.ticket.id));
    expect(ticket.ownerUserId).toBeNull();
    const audit = await db.select().from(auditLogs).where(eq(auditLogs.targetId, user.id));
    expect(audit.map((row) => row.action)).toEqual(["user.deleted"]);
  });

  it("needs the right password", async () => {
    const { user, headers } = await newBuyer();
    expect(await errorOf(auth.api.deleteUser({ body: { password: "wrong-password-123" }, headers }))).toBeTruthy();
    expect(await exists(user.id)).toBe(true);
  });

  it("refuses while the account holds tickets for an event still to come", async () => {
    const { user, headers } = await newBuyer();
    await ticketFor(user.id, false);
    expect(await errorOf(auth.api.deleteUser({ body: { password: PASSWORD }, headers }))).toMatch(/tickets for events that haven't happened yet/);
    expect(await exists(user.id)).toBe(true);
  });

  it("sends organizers to support", async () => {
    const { user, headers } = await newBuyer();
    await db.update(users).set({ role: "organizer" }).where(eq(users.id, user.id));
    await db.insert(organizerProfiles).values({ userId: user.id, slug: `org-${user.id.slice(0, 8)}`, displayName: "Org", email: user.email, phone: "+2348012345678" });
    expect(await errorOf(auth.api.deleteUser({ body: { password: PASSWORD }, headers }))).toMatch(/Organizer and admin accounts/);
    expect(await exists(user.id)).toBe(true);
  });

  it("sends door staff who have scanned tickets to support", async () => {
    const { user, headers } = await newBuyer();
    const { event } = await createTicket(db);
    await db.insert(checkIns).values({ eventId: event.id, scannedBy: user.id, method: "manual", result: "invalid" });
    expect(await errorOf(auth.api.deleteUser({ body: { password: PASSWORD }, headers }))).toMatch(/checked guests in/);
    expect(await exists(user.id)).toBe(true);
  });
});
