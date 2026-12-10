import { createHash, randomBytes } from "node:crypto";

import { and, eq, isNull, lte, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { notify } from "@/features/notifications/service";
import { maskEmail } from "@/features/payments/queries";
import { randomCode } from "@/lib/codes";
import { formatDate, formatEventRange, formatTime } from "@/lib/dates";
import { ticketTransferMessage, type EmailMessage } from "@/lib/email/templates";
import { AppError } from "@/lib/errors";

const { events, orderItems, tickets, ticketTiers, ticketTransfers, users } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// A transfer waits this long for the recipient, or until the event starts if that's sooner.
export const TRANSFER_TTL_MS = 72 * 60 * 60 * 1000;

export const hashTransferToken = (token: string) => createHash("sha256").update(token).digest("hex");

type StartDeps = { send: (message: EmailMessage) => Promise<void>; appUrl: string };

// Sends one of the user's tickets to someone else by email. Nothing changes hands yet: the
// sender's ticket keeps working until the recipient accepts.
export async function startTransfer(
  db: Db,
  deps: StartDeps,
  input: { userId: string; ticketId: string; toEmail: string },
  now: Date,
): Promise<void> {
  const [sender] = await db.select().from(users).where(eq(users.id, input.userId));
  if (!sender?.emailVerified) throw new AppError("FORBIDDEN", "Confirm your email address before transferring tickets.");
  const toEmail = input.toEmail.trim().toLowerCase();
  if (toEmail === sender.email) throw new AppError("VALIDATION_ERROR", "That's your own email.", { toEmail: ["Enter the other person's email."] });

  const [ticket] = await db
    .select({
      id: tickets.id,
      status: tickets.status,
      checkedInAt: tickets.checkedInAt,
      tierName: orderItems.tierName,
      transferable: ticketTiers.isTransferable,
      event: { title: events.title, startsAt: events.startsAt, endsAt: events.endsAt, timezone: events.timezone },
    })
    .from(tickets)
    .innerJoin(events, eq(events.id, tickets.eventId))
    .innerJoin(orderItems, eq(orderItems.id, tickets.orderItemId))
    .innerJoin(ticketTiers, eq(ticketTiers.id, orderItems.tierId))
    .where(and(eq(tickets.id, input.ticketId), eq(tickets.ownerUserId, sender.id)));
  if (!ticket) throw new AppError("NOT_FOUND", "Ticket not found.");
  assertTransferable(ticket, now);

  // A transfer nobody accepted in time no longer blocks a new one.
  await db
    .update(ticketTransfers)
    .set({ status: "expired" })
    .where(and(eq(ticketTransfers.ticketId, ticket.id), eq(ticketTransfers.status, "pending"), lte(ticketTransfers.expiresAt, now)));

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Math.min(now.getTime() + TRANSFER_TTL_MS, ticket.event.startsAt.getTime()));
  // One open transfer per ticket (a partial unique index), so two quick submits can't both go out.
  const [transfer] = await db
    .insert(ticketTransfers)
    .values({ ticketId: ticket.id, fromUserId: sender.id, toEmail, tokenHash: hashTransferToken(token), expiresAt })
    .onConflictDoNothing()
    .returning({ id: ticketTransfers.id });
  if (!transfer) throw new AppError("CONFLICT", "This ticket is already waiting to be accepted. Cancel that transfer first.");

  try {
    await deps.send(
      ticketTransferMessage({
        to: toEmail,
        senderName: sender.name,
        eventTitle: ticket.event.title,
        when: formatEventRange(ticket.event.startsAt, ticket.event.endsAt, ticket.event.timezone),
        tierName: ticket.tierName,
        url: new URL(`/transfers/${token}`, deps.appUrl).toString(),
      }),
    );
  } catch (error) {
    // The recipient would never hear of it, so don't leave it open.
    await db.delete(ticketTransfers).where(eq(ticketTransfers.id, transfer.id));
    throw error;
  }

  // Only a verified account: anyone can sign up with an address, and this names the sender and event.
  // No link, because the accept link's token is only ever stored hashed; the email carries it.
  const [recipient] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, toEmail), eq(users.emailVerified, true)));
  if (recipient) {
    const { timezone } = ticket.event;
    await notify(db, recipient.id, {
      type: "transfer_received",
      title: `${sender.name} sent you a ticket`,
      body: `${ticket.tierName} for ${ticket.event.title}. Open the email we sent to ${toEmail} to accept it by ${formatDate(expiresAt, timezone)}, ${formatTime(expiresAt, timezone)}.`,
      link: null,
    });
  }
}

function assertTransferable(ticket: { status: string; checkedInAt: Date | null; transferable: boolean; event: { startsAt: Date } }, now: Date) {
  if (!ticket.transferable) throw new AppError("CONFLICT", "The organizer has made this ticket type non-transferable.");
  if (ticket.status !== "valid") throw new AppError("CONFLICT", "This ticket is no longer valid, so it can't be transferred.");
  if (ticket.checkedInAt) throw new AppError("CONFLICT", "This ticket has already been used.");
  if (ticket.event.startsAt <= now) throw new AppError("CONFLICT", "Tickets can't be transferred once the event has started.");
}

// The sender takes a pending transfer back; the link stops working.
export async function cancelTransfer(db: Db, input: { userId: string; transferId: string }): Promise<void> {
  const cancelled = await db
    .update(ticketTransfers)
    .set({ status: "cancelled" })
    .where(and(eq(ticketTransfers.id, input.transferId), eq(ticketTransfers.fromUserId, input.userId), eq(ticketTransfers.status, "pending")))
    .returning({ id: ticketTransfers.id });
  if (cancelled.length === 0) throw new AppError("CONFLICT", "This transfer can't be cancelled: it was already accepted, cancelled or has expired.");
}

// What the accept page shows about a transfer link, or null if the link is unknown.
export async function getTransferByToken(db: Db, token: string) {
  const [transfer] = await db
    .select({
      id: ticketTransfers.id,
      status: ticketTransfers.status,
      toEmail: ticketTransfers.toEmail,
      expiresAt: ticketTransfers.expiresAt,
      senderName: users.name,
      tierName: orderItems.tierName,
      event: { title: events.title, slug: events.slug, startsAt: events.startsAt, endsAt: events.endsAt, timezone: events.timezone },
    })
    .from(ticketTransfers)
    .innerJoin(tickets, eq(tickets.id, ticketTransfers.ticketId))
    .innerJoin(events, eq(events.id, tickets.eventId))
    .innerJoin(orderItems, eq(orderItems.id, tickets.orderItemId))
    .leftJoin(users, eq(users.id, ticketTransfers.fromUserId))
    .where(eq(ticketTransfers.tokenHash, hashTransferToken(token)));
  return transfer ?? null;
}

// The recipient takes the ticket: it moves to their account under their name, its token version
// goes up and it gets a new manual code, so no QR code, PDF or code the sender had still works.
export async function acceptTransfer(db: Db, input: { userId: string; token: string }, now: Date): Promise<{ ticketId: string }> {
  const [recipient] = await db.select().from(users).where(eq(users.id, input.userId));
  if (!recipient?.emailVerified) throw new AppError("FORBIDDEN", "Confirm your email address, then open the link again.");

  // Dead ends that must be recorded (expired, no longer transferable) are returned rather than
  // thrown, so the transaction commits the status before the error reaches the user.
  const outcome = await db.transaction(async (tx): Promise<{ ticketId: string; senderId: string } | { failed: string }> => {
    const [transfer] = await tx
      .select()
      .from(ticketTransfers)
      .where(eq(ticketTransfers.tokenHash, hashTransferToken(input.token)))
      .for("update");
    if (!transfer) throw new AppError("NOT_FOUND", "This transfer link isn't valid.");
    if (transfer.status === "accepted") throw new AppError("CONFLICT", "This ticket has already been accepted.");
    if (transfer.status === "cancelled") throw new AppError("CONFLICT", "The sender cancelled this transfer.");
    if (transfer.status === "expired" || transfer.expiresAt <= now) {
      await tx.update(ticketTransfers).set({ status: "expired" }).where(eq(ticketTransfers.id, transfer.id));
      return { failed: "This transfer link has expired. Ask the sender to send the ticket again." };
    }
    // The link went to one address; whoever holds it must prove they own that address.
    if (transfer.toEmail !== recipient.email) {
      throw new AppError("FORBIDDEN", `This ticket was sent to ${maskEmail(transfer.toEmail)}. Sign in with that email to accept it.`);
    }

    // Only if the sender still owns a usable ticket: these conditions are the guard against two
    // owners, whatever else happened since the transfer was sent.
    const senderId = transfer.fromUserId;
    const [moved] = senderId
      ? await tx
          .update(tickets)
          .set({
            ownerUserId: recipient.id,
            holderName: recipient.name,
            holderEmail: recipient.email,
            tokenVersion: sql`${tickets.tokenVersion} + 1`,
            code: randomCode(8),
          })
          .where(
            and(
              eq(tickets.id, transfer.ticketId),
              eq(tickets.ownerUserId, senderId),
              eq(tickets.status, "valid"),
              isNull(tickets.checkedInAt),
            ),
          )
          .returning({ id: tickets.id })
      : [];
    if (!moved || !senderId) {
      await tx.update(ticketTransfers).set({ status: "cancelled" }).where(eq(ticketTransfers.id, transfer.id));
      return { failed: "This ticket can no longer be transferred." };
    }

    await tx
      .update(ticketTransfers)
      .set({ status: "accepted", toUserId: recipient.id, acceptedAt: now })
      .where(eq(ticketTransfers.id, transfer.id));
    return { ticketId: moved.id, senderId };
  });

  if ("failed" in outcome) throw new AppError("CONFLICT", outcome.failed);
  await notifySenderOfAccept(db, outcome, recipient.name);
  return { ticketId: outcome.ticketId };
}

async function notifySenderOfAccept(db: Db, accepted: { ticketId: string; senderId: string }, recipientName: string) {
  const [ticket] = await db
    .select({ tierName: orderItems.tierName, eventTitle: events.title })
    .from(tickets)
    .innerJoin(events, eq(events.id, tickets.eventId))
    .innerJoin(orderItems, eq(orderItems.id, tickets.orderItemId))
    .where(eq(tickets.id, accepted.ticketId));
  if (!ticket) return;
  await notify(db, accepted.senderId, {
    type: "transfer_accepted",
    title: `${recipientName} accepted your ticket`,
    body: `${ticket.tierName} for ${ticket.eventTitle} is now theirs. Your copy of it no longer works.`,
    link: "/account/tickets?view=transfers",
  });
}
