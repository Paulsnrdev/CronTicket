import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { DEFAULT_NOTIFICATION_PREFS, notifications, orders, tickets, users } from "@/db/schema";
import { countUnread, listNotifications } from "@/features/notifications/queries";
import { isSafeLink, markAllRead, notify, openNotification } from "@/features/notifications/service";
import { sendOrderConfirmation } from "@/features/orders/confirmation";
import { acceptTransfer, startTransfer } from "@/features/transfers/service";
import type { EmailMessage } from "@/lib/email/templates";

import { createTicket, createUser } from "../helpers/factories";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
// The factory's events start on 14 March 2027.
const now = new Date("2026-12-10T12:00:00Z");

beforeAll(async () => {
  ({ db } = await createTestDb());
});

async function person({ verified = true, inApp = true } = {}) {
  const user = await createUser(db);
  const [updated] = await db
    .update(users)
    .set({ email: `n-${randomUUID().slice(0, 8)}@example.com`, emailVerified: verified, notificationPrefs: { ...DEFAULT_NOTIFICATION_PREFS, inApp } })
    .where(eq(users.id, user.id))
    .returning();
  return updated;
}

const mailbox = () => {
  const sent: EmailMessage[] = [];
  return { sent, send: async (message: EmailMessage) => void sent.push(message) };
};

const inbox = (userId: string) => listNotifications(db, userId);

describe("transfer notifications", () => {
  it("tells a recipient with an account, then tells the sender when they accept", async () => {
    const sender = await person();
    const recipient = await person();
    const { ticket, order } = await createTicket(db);
    await db.update(orders).set({ userId: sender.id }).where(eq(orders.id, order.id));
    await db.update(tickets).set({ ownerUserId: sender.id }).where(eq(tickets.id, ticket.id));
    const mail = mailbox();

    await startTransfer(db, { send: mail.send, appUrl: "https://cronticket.test" }, { userId: sender.id, ticketId: ticket.id, toEmail: recipient.email }, now);

    const [received] = await inbox(recipient.id);
    expect(received).toMatchObject({ title: `${sender.name} sent you a ticket`, link: null });
    expect(received.body).toContain(recipient.email);
    // The accept link stays in the email only: its token is never stored readable.
    const token = (mail.sent[0].text.split("\n").at(-1) ?? "").split("/transfers/")[1];
    expect(received.body).not.toContain(token);

    await acceptTransfer(db, { userId: recipient.id, token }, now);
    expect(await inbox(sender.id)).toMatchObject([
      { title: `${recipient.name} accepted your ticket`, link: "/account/tickets?view=transfers" },
    ]);
  });

  it("tells nobody when the address belongs to an unverified account", async () => {
    const sender = await person();
    const unverified = await person({ verified: false });
    const { ticket } = await createTicket(db);
    await db.update(tickets).set({ ownerUserId: sender.id }).where(eq(tickets.id, ticket.id));

    await startTransfer(db, { send: mailbox().send, appUrl: "https://cronticket.test" }, { userId: sender.id, ticketId: ticket.id, toEmail: unverified.email }, now);

    expect(await inbox(unverified.id)).toEqual([]);
  });
});

describe("order notifications", () => {
  const deps = (send: (message: EmailMessage) => Promise<void>) => ({
    send,
    renderPdf: async () => Buffer.from("%PDF-"),
    appUrl: "https://cronticket.test",
    orderSecret: "s".repeat(32),
    ticketSecret: "t".repeat(32),
  });

  it("tells a signed-in buyer once that their tickets are ready", async () => {
    const buyer = await person();
    const { order } = await createTicket(db);
    await db.update(orders).set({ userId: buyer.id }).where(eq(orders.id, order.id));
    const mail = mailbox();

    await sendOrderConfirmation(db, deps(mail.send), order.id, now);
    await sendOrderConfirmation(db, deps(mail.send), order.id, now);

    expect(await inbox(buyer.id)).toMatchObject([{ link: "/account/tickets" }]);
    expect((await inbox(buyer.id))[0].body).toContain(order.reference);
  });

  it("doesn't notify when the email failed, so the retry is the one that does", async () => {
    const buyer = await person();
    const { order } = await createTicket(db);
    await db.update(orders).set({ userId: buyer.id }).where(eq(orders.id, order.id));

    await sendOrderConfirmation(db, deps(async () => Promise.reject(new Error("Resend is down"))), order.id, now);
    expect(await inbox(buyer.id)).toEqual([]);

    await sendOrderConfirmation(db, deps(mailbox().send), order.id, now);
    expect(await inbox(buyer.id)).toHaveLength(1);
  });
  it("tells the organizer only when sales pass a milestone, once each, without counting complimentary tickets", async () => {
    const { order, organizer, event, item, tier } = await createTicket(db);
    let seq = 1;
    const mail = mailbox();
    // Adds tickets to the event under the factory's order, as if more were sold.
    const sellMore = async (count: number) => {
      await db.insert(tickets).values(
        Array.from({ length: count }, () => ({
          orderItemId: item.id,
          eventId: event.id,
          tierId: tier.id,
          seq: ++seq,
          holderName: "Ada Obi",
          holderEmail: "ada@example.com",
          code: randomUUID().slice(0, 8).toUpperCase(),
        })),
      );
    };
    const confirm = async () => {
      await db.update(orders).set({ confirmationSentAt: null }).where(eq(orders.id, order.id));
      await sendOrderConfirmation(db, deps(mail.send), order.id, now);
    };

    await confirm();
    expect(await inbox(organizer.userId)).toEqual([]);

    await sellMore(9); // 10 sold
    await confirm();
    await confirm();
    expect(await inbox(organizer.userId)).toMatchObject([
      { title: `10 tickets sold for ${event.title}`, link: `/organizer/events/${event.id}/attendees` },
    ]);

    await sellMore(40); // 50 sold: past 25 and 50 at once, announced as 50
    await confirm();
    expect((await inbox(organizer.userId)).map((n) => n.title)).toEqual([
      `50 tickets sold for ${event.title}`,
      `10 tickets sold for ${event.title}`,
    ]);

    const gift = await createTicket(db);
    await db.update(orders).set({ isComplimentary: true }).where(eq(orders.id, gift.order.id));
    await sendOrderConfirmation(db, deps(mail.send), gift.order.id, now);
    expect(await inbox(gift.organizer.userId)).toEqual([]);
  });
});

describe("notification inbox", () => {
  const sample = { type: "order_paid", title: "Your tickets are ready", body: "1 ticket", link: "/account/tickets" } as const;

  it("respects the in-app switch", async () => {
    const muted = await person({ inApp: false });
    await notify(db, muted.id, sample);
    expect(await inbox(muted.id)).toEqual([]);
  });

  it("counts unread, opens only the user's own, and marks all read", async () => {
    const user = await person();
    const other = await person();
    await notify(db, user.id, sample);
    await notify(db, user.id, { ...sample, link: null });
    expect(await countUnread(db, user.id)).toBe(2);

    const [first] = await db.select().from(notifications).where(eq(notifications.userId, user.id));
    expect(await openNotification(db, other.id, first.id, now)).toBeNull();
    expect(await countUnread(db, user.id)).toBe(2);
    await openNotification(db, user.id, first.id, now);
    expect(await countUnread(db, user.id)).toBe(1);

    await markAllRead(db, user.id, now);
    expect(await countUnread(db, user.id)).toBe(0);
  });

  it.each([
    ["/account/tickets", true],
    ["/account/tickets?view=transfers", true],
    ["//evil.example", false],
    ["/\\evil.example", false],
    ["https://evil.example", false],
    ["javascript:alert(1)", false],
  ])("isSafeLink(%s) is %s", (link, safe) => {
    expect(isSafeLink(link)).toBe(safe);
  });
});
