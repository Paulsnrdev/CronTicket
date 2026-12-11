import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { auditLogs, events, eventStaff, eventStaffInvites, users } from "@/db/schema";
import { listEventScanners } from "@/features/scanner/queries";
import { acceptScannerInvite, getInviteByToken, inviteScanner, MAX_SCANNERS, removeScanner, revokeInvite } from "@/features/scanner/staff";
import type { EmailMessage } from "@/lib/email/templates";
import { AppError } from "@/lib/errors";

import { createEvent, createUser } from "../helpers/factories";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
// The factory's events run on 14 March 2027, 19:00 to 00:00 Lagos time.
const now = new Date("2026-12-10T12:00:00Z");
const appUrl = "https://cronticket.test";

beforeAll(async () => {
  ({ db } = await createTestDb());
});

async function person({ verified = true } = {}) {
  const user = await createUser(db);
  const [updated] = await db
    .update(users)
    .set({ email: `door-${randomUUID().slice(0, 8)}@example.com`, emailVerified: verified })
    .where(eq(users.id, user.id))
    .returning();
  return updated;
}

const mailbox = () => {
  const sent: EmailMessage[] = [];
  return { sent, send: async (message: EmailMessage) => void sent.push(message) };
};

// The accept link is the last line of the plain-text email.
const tokenFrom = (message: EmailMessage) => (message.text.split("\n").at(-1) ?? "").split("/scanner-invites/")[1];

async function setup() {
  const { event, organizer } = await createEvent(db);
  const [owner] = await db.select().from(users).where(eq(users.id, organizer.userId));
  return { event, organizer, owner };
}

async function invite(email: string, ctx: Awaited<ReturnType<typeof setup>>, mail = mailbox(), at = now) {
  await inviteScanner(db, { send: mail.send, appUrl }, ctx.owner, ctx.organizer.id, { eventId: ctx.event.id, email }, at);
  return tokenFrom(mail.sent.at(-1) as EmailMessage);
}

async function expectError(promise: Promise<unknown>, code: string) {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
  return error as AppError;
}

describe("inviting a scanner", () => {
  it("emails a link that the invited, verified account can accept once", async () => {
    const ctx = await setup();
    const scanner = await person();
    const mail = mailbox();

    const token = await invite(scanner.email.toUpperCase(), ctx, mail);
    expect(mail.sent[0]).toMatchObject({ to: scanner.email, subject: `Scan tickets for ${ctx.event.title}` });
    // Only the hash is stored.
    const [row] = await db.select().from(eventStaffInvites).where(eq(eventStaffInvites.eventId, ctx.event.id));
    expect(row.tokenHash).not.toBe(token);
    expect(await getInviteByToken(db, token)).toMatchObject({ email: scanner.email, organizerName: "Lagos Live" });

    expect(await acceptScannerInvite(db, { userId: scanner.id, token }, now)).toEqual({ eventTitle: ctx.event.title });
    const { staff, invites } = await listEventScanners(db, ctx.organizer.id, ctx.event.id);
    expect(staff).toMatchObject([{ email: scanner.email }]);
    expect(invites).toEqual([]);

    // Used up.
    await expectError(acceptScannerInvite(db, { userId: scanner.id, token }, now), "NOT_FOUND");
    const actions = await db.select({ action: auditLogs.action }).from(auditLogs).where(eq(auditLogs.targetId, ctx.event.id));
    expect(actions.map((a) => a.action).sort()).toEqual(["event_staff.invited", "event_staff.joined"]);
  });

  it("refuses another account, an unverified account and an expired link", async () => {
    const ctx = await setup();
    const invited = await person();
    const stranger = await person();
    const token = await invite(invited.email, ctx);

    const wrong = await expectError(acceptScannerInvite(db, { userId: stranger.id, token }, now), "FORBIDDEN");
    expect(wrong.message).not.toContain(invited.email);

    await db.update(users).set({ emailVerified: false }).where(eq(users.id, invited.id));
    await expectError(acceptScannerInvite(db, { userId: invited.id, token }, now), "FORBIDDEN");
    await db.update(users).set({ emailVerified: true }).where(eq(users.id, invited.id));

    const later = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000);
    await expectError(acceptScannerInvite(db, { userId: invited.id, token }, later), "CONFLICT");
    expect(await db.select().from(eventStaff).where(eq(eventStaff.eventId, ctx.event.id))).toEqual([]);
  });

  it("replaces the link when the same email is invited again", async () => {
    const ctx = await setup();
    const scanner = await person();
    const first = await invite(scanner.email, ctx);
    const second = await invite(scanner.email, ctx);

    expect((await listEventScanners(db, ctx.organizer.id, ctx.event.id)).invites).toHaveLength(1);
    await expectError(acceptScannerInvite(db, { userId: scanner.id, token: first }, now), "NOT_FOUND");
    await acceptScannerInvite(db, { userId: scanner.id, token: second }, now);
  });

  it("ends the link when the event ends, if that's sooner than a week", async () => {
    const ctx = await setup();
    const scanner = await person();
    const close = new Date(ctx.event.endsAt.getTime() - 60 * 60 * 1000);
    await invite(scanner.email, ctx, mailbox(), close);
    const [row] = await db.select().from(eventStaffInvites).where(eq(eventStaffInvites.eventId, ctx.event.id));
    expect(row.expiresAt).toEqual(ctx.event.endsAt);
  });

  it("refuses the organizer's own email, an existing scanner, another organizer's event, an ended or cancelled event", async () => {
    const ctx = await setup();
    await expectError(invite(ctx.owner.email, ctx), "VALIDATION_ERROR");

    const scanner = await person();
    await acceptScannerInvite(db, { userId: scanner.id, token: await invite(scanner.email, ctx) }, now);
    await expectError(invite(scanner.email, ctx), "CONFLICT");

    const other = await setup();
    await expectError(
      inviteScanner(db, { send: mailbox().send, appUrl }, ctx.owner, ctx.organizer.id, { eventId: other.event.id, email: "x@example.com" }, now),
      "NOT_FOUND",
    );

    await expectError(invite("late@example.com", ctx, mailbox(), ctx.event.endsAt), "CONFLICT");
    await db.update(events).set({ status: "cancelled" }).where(eq(events.id, ctx.event.id));
    await expectError(invite("gone@example.com", ctx), "CONFLICT");
  });

  it("doesn't keep an invitation whose email failed to send", async () => {
    const ctx = await setup();
    const failing = { send: async () => Promise.reject(new Error("Resend is down")), appUrl };
    await expect(inviteScanner(db, failing, ctx.owner, ctx.organizer.id, { eventId: ctx.event.id, email: "a@example.com" }, now)).rejects.toThrow();
    expect(await db.select().from(eventStaffInvites).where(eq(eventStaffInvites.eventId, ctx.event.id))).toEqual([]);
  });

  it(`stops at ${MAX_SCANNERS} scanners and invitations per event`, async () => {
    const ctx = await setup();
    await db.insert(eventStaffInvites).values(
      Array.from({ length: MAX_SCANNERS }, (_, i) => ({
        eventId: ctx.event.id,
        email: `gate-${i}@example.com`,
        tokenHash: randomUUID(),
        expiresAt: ctx.event.endsAt,
      })),
    );
    await expectError(invite("one-more@example.com", ctx), "CONFLICT");
  });
});

describe("managing the door team", () => {
  it("withdraws an invitation and removes a scanner, only for the organizer's own events", async () => {
    const ctx = await setup();
    const other = await setup();
    const scanner = await person();
    await acceptScannerInvite(db, { userId: scanner.id, token: await invite(scanner.email, ctx) }, now);
    await invite("pending@example.com", ctx);
    const { staff, invites } = await listEventScanners(db, ctx.organizer.id, ctx.event.id);

    // Another organizer sees nothing and can change nothing.
    expect(await listEventScanners(db, other.organizer.id, ctx.event.id)).toEqual({ staff: [], invites: [] });
    await expectError(revokeInvite(db, other.owner.id, other.organizer.id, invites[0].id), "NOT_FOUND");
    await expectError(removeScanner(db, other.owner.id, other.organizer.id, staff[0].id), "NOT_FOUND");

    await revokeInvite(db, ctx.owner.id, ctx.organizer.id, invites[0].id);
    await removeScanner(db, ctx.owner.id, ctx.organizer.id, staff[0].id);
    expect(await listEventScanners(db, ctx.organizer.id, ctx.event.id)).toEqual({ staff: [], invites: [] });

    const removed = await db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(and(eq(auditLogs.targetId, ctx.event.id), eq(auditLogs.actorId, ctx.owner.id)));
    expect(removed.map((a) => a.action).sort()).toEqual([
      "event_staff.invite_revoked",
      "event_staff.invited",
      "event_staff.invited",
      "event_staff.removed",
    ]);
  });
});
