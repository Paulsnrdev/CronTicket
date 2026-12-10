import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { events, orders, tickets, ticketTiers, ticketTransfers, users } from "@/db/schema";
import { getOrderWithTickets } from "@/features/orders/queries";
import { listTransferHistory } from "@/features/transfers/queries";
import { acceptTransfer, cancelTransfer, startTransfer } from "@/features/transfers/service";
import type { EmailMessage } from "@/lib/email/templates";
import { signTicketToken, verifyTicketToken } from "@/lib/ticket-token";

import { createTicket, createUser } from "../helpers/factories";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
// The factory's events start on 14 March 2027.
const now = new Date("2026-12-10T12:00:00Z");
const SECRET = "t".repeat(32);

beforeAll(async () => {
  ({ db } = await createTestDb());
});

async function person({ verified = true } = {}) {
  const user = await createUser(db);
  const email = `p-${randomUUID().slice(0, 8)}@example.com`;
  const [updated] = await db.update(users).set({ email, emailVerified: verified }).where(eq(users.id, user.id)).returning();
  return updated;
}

// A sender who owns a ticket (bought while signed in), a recipient, and a mailbox.
async function setup({ senderVerified = true } = {}) {
  const sender = await person({ verified: senderVerified });
  const recipient = await person();
  const { ticket, order, event } = await createTicket(db);
  await db.update(orders).set({ userId: sender.id }).where(eq(orders.id, order.id));
  await db.update(tickets).set({ ownerUserId: sender.id }).where(eq(tickets.id, ticket.id));
  const sent: EmailMessage[] = [];
  const deps = { send: async (message: EmailMessage) => void sent.push(message), appUrl: "https://cronticket.test" };
  const tokenFromEmail = () => (sent.at(-1)?.text.split("\n").at(-1) ?? "").split("/transfers/")[1];
  return { sender, recipient, ticket, order, event, sent, deps, tokenFromEmail };
}

const errorCode = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: { code?: string }) => error.code,
  );
const ticketRow = async (id: string) => (await db.select().from(tickets).where(eq(tickets.id, id)))[0];

describe("ticket transfers", () => {
  it("moves the ticket to the recipient and voids the sender's QR code and manual code", async () => {
    const s = await setup();
    const oldQr = signTicketToken(s.ticket.id, s.ticket.tokenVersion, SECRET);

    await startTransfer(db, s.deps, { userId: s.sender.id, ticketId: s.ticket.id, toEmail: s.recipient.email.toUpperCase() }, now);
    expect(s.sent[0]).toMatchObject({ to: s.recipient.email });
    // Nothing moves until the recipient accepts.
    expect((await ticketRow(s.ticket.id)).ownerUserId).toBe(s.sender.id);

    const { ticketId } = await acceptTransfer(db, { userId: s.recipient.id, token: s.tokenFromEmail() }, now);

    const moved = await ticketRow(ticketId);
    expect(moved).toMatchObject({ ownerUserId: s.recipient.id, holderEmail: s.recipient.email, holderName: s.recipient.name, tokenVersion: 2 });
    expect(moved.code).not.toBe(s.ticket.code);
    // The old QR still has a valid signature, but names a version the ticket no longer has.
    expect(verifyTicketToken(oldQr, SECRET)?.tokenVersion).toBe(1);
    expect(signTicketToken(moved.id, moved.tokenVersion, SECRET)).not.toBe(oldQr);
    // The buyer's order link no longer shows it.
    const order = await getOrderWithTickets(db, s.order.id);
    expect(order?.tickets[0].transferred).toBe(true);
  });

  it("only accepts for the email it was sent to, and only once", async () => {
    const s = await setup();
    const stranger = await person();
    const unverified = await person({ verified: false });
    await db.update(users).set({ email: `x-${s.recipient.email}` }).where(eq(users.id, unverified.id));
    await startTransfer(db, s.deps, { userId: s.sender.id, ticketId: s.ticket.id, toEmail: s.recipient.email }, now);
    const token = s.tokenFromEmail();

    expect(await errorCode(acceptTransfer(db, { userId: stranger.id, token }, now))).toBe("FORBIDDEN");
    expect(await errorCode(acceptTransfer(db, { userId: unverified.id, token }, now))).toBe("FORBIDDEN");
    await acceptTransfer(db, { userId: s.recipient.id, token }, now);
    expect(await errorCode(acceptTransfer(db, { userId: s.recipient.id, token }, now))).toBe("CONFLICT");
    expect(await errorCode(cancelTransfer(db, { userId: s.sender.id, transferId: (await db.select().from(ticketTransfers).where(eq(ticketTransfers.ticketId, s.ticket.id)))[0].id }))).toBe("CONFLICT");
  });

  it("refuses unverified senders, sending to yourself, a second open transfer, used tickets and non-transferable types", async () => {
    const unverified = await setup({ senderVerified: false });
    expect(await errorCode(startTransfer(db, unverified.deps, { userId: unverified.sender.id, ticketId: unverified.ticket.id, toEmail: unverified.recipient.email }, now))).toBe("FORBIDDEN");

    const s = await setup();
    expect(await errorCode(startTransfer(db, s.deps, { userId: s.sender.id, ticketId: s.ticket.id, toEmail: s.sender.email }, now))).toBe("VALIDATION_ERROR");
    await startTransfer(db, s.deps, { userId: s.sender.id, ticketId: s.ticket.id, toEmail: s.recipient.email }, now);
    expect(await errorCode(startTransfer(db, s.deps, { userId: s.sender.id, ticketId: s.ticket.id, toEmail: "someone@example.com" }, now))).toBe("CONFLICT");

    const used = await setup();
    await db.update(tickets).set({ checkedInAt: now }).where(eq(tickets.id, used.ticket.id));
    expect(await errorCode(startTransfer(db, used.deps, { userId: used.sender.id, ticketId: used.ticket.id, toEmail: used.recipient.email }, now))).toBe("CONFLICT");

    const started = await setup();
    await db.update(events).set({ startsAt: new Date(now.getTime() - 1000) }).where(eq(events.id, started.event.id));
    expect(await errorCode(startTransfer(db, started.deps, { userId: started.sender.id, ticketId: started.ticket.id, toEmail: started.recipient.email }, now))).toBe("CONFLICT");

    const locked = await setup();
    await db.update(ticketTiers).set({ isTransferable: false }).where(eq(ticketTiers.id, locked.ticket.tierId));
    expect(await errorCode(startTransfer(db, locked.deps, { userId: locked.sender.id, ticketId: locked.ticket.id, toEmail: locked.recipient.email }, now))).toBe("CONFLICT");
    expect(locked.sent).toHaveLength(0);

    // Someone else's ticket looks like no ticket at all.
    expect(await errorCode(startTransfer(db, s.deps, { userId: s.recipient.id, ticketId: s.ticket.id, toEmail: "x@example.com" }, now))).toBe("NOT_FOUND");
  });

  it("stops a cancelled or expired link from working, and records the expiry", async () => {
    const s = await setup();
    await startTransfer(db, s.deps, { userId: s.sender.id, ticketId: s.ticket.id, toEmail: s.recipient.email }, now);
    const [open] = await db.select().from(ticketTransfers).where(eq(ticketTransfers.ticketId, s.ticket.id));
    await cancelTransfer(db, { userId: s.sender.id, transferId: open.id });
    expect(await errorCode(acceptTransfer(db, { userId: s.recipient.id, token: s.tokenFromEmail() }, now))).toBe("CONFLICT");

    // A new transfer is allowed once the first is closed; this one runs out.
    await startTransfer(db, s.deps, { userId: s.sender.id, ticketId: s.ticket.id, toEmail: s.recipient.email }, now);
    const later = new Date(now.getTime() + 73 * 60 * 60 * 1000);
    expect(await errorCode(acceptTransfer(db, { userId: s.recipient.id, token: s.tokenFromEmail() }, later))).toBe("CONFLICT");
    const statuses = (await db.select().from(ticketTransfers).where(eq(ticketTransfers.ticketId, s.ticket.id))).map((t) => t.status).sort();
    expect(statuses).toEqual(["cancelled", "expired"]);
    expect((await ticketRow(s.ticket.id)).ownerUserId).toBe(s.sender.id);
  });

  it("keeps a history for both sides", async () => {
    const s = await setup();
    await startTransfer(db, s.deps, { userId: s.sender.id, ticketId: s.ticket.id, toEmail: s.recipient.email }, now);
    await acceptTransfer(db, { userId: s.recipient.id, token: s.tokenFromEmail() }, now);

    expect(await listTransferHistory(db, s.sender.id, now)).toMatchObject([{ direction: "sent", status: "accepted", toEmail: s.recipient.email }]);
    expect(await listTransferHistory(db, s.recipient.id, now)).toMatchObject([{ direction: "received", senderName: s.sender.name }]);
  });
});
