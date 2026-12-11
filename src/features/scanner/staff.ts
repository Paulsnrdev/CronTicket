import { createHash, randomBytes } from "node:crypto";

import { and, count, eq, inArray } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { maskEmail } from "@/features/payments/queries";
import { formatDate, formatEventRange, formatTime } from "@/lib/dates";
import { scannerInviteMessage, type EmailMessage } from "@/lib/email/templates";
import { AppError } from "@/lib/errors";

const { auditLogs, events, eventStaff, eventStaffInvites, organizerProfiles, users } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// An invitation waits this long, or until the event ends if that's sooner.
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
// Scanners plus open invitations, per event. Enough for a stadium's gates; stops a runaway list.
export const MAX_SCANNERS = 50;

export const hashInviteToken = (token: string) => createHash("sha256").update(token).digest("hex");

const CLOSED: Record<string, string> = {
  suspended: "This event has been suspended. Contact support to change it.",
  cancelled: "This event was cancelled.",
};

// The organizer's own events, for scoping deletes.
const ownEvents = (db: Db, organizerId: string) =>
  db.select({ id: events.id }).from(events).where(eq(events.organizerId, organizerId));

type InviteDeps = { send: (message: EmailMessage) => Promise<void>; appUrl: string };

// Emails someone a link to join the event's door team. Nothing is granted until they accept, signed
// in with that address. Inviting the same email again replaces the earlier link.
export async function inviteScanner(
  db: Db,
  deps: InviteDeps,
  actor: { id: string; email: string },
  organizerId: string,
  input: { eventId: string; email: string },
  now: Date,
): Promise<void> {
  const email = input.email.trim().toLowerCase();
  if (email === actor.email.toLowerCase()) {
    throw new AppError("VALIDATION_ERROR", "You can already scan your own events.", { email: ["Enter your team member's email."] });
  }

  const [event] = await db
    .select({
      id: events.id,
      title: events.title,
      status: events.status,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      timezone: events.timezone,
      organizerName: organizerProfiles.displayName,
    })
    .from(events)
    .innerJoin(organizerProfiles, eq(organizerProfiles.id, events.organizerId))
    .where(and(eq(events.id, input.eventId), eq(events.organizerId, organizerId)));
  if (!event) throw new AppError("NOT_FOUND", "Event not found.");
  if (CLOSED[event.status]) throw new AppError("CONFLICT", CLOSED[event.status]);
  if (event.endsAt <= now) throw new AppError("CONFLICT", "This event has ended.");

  const [member] = await db
    .select({ id: eventStaff.id })
    .from(eventStaff)
    .innerJoin(users, eq(users.id, eventStaff.userId))
    .where(and(eq(eventStaff.eventId, event.id), eq(users.email, email)));
  if (member) throw new AppError("CONFLICT", "They're already a scanner for this event.", { email: ["Already on your door team."] });

  const [[staff], [invites]] = await Promise.all([
    db.select({ n: count() }).from(eventStaff).where(eq(eventStaff.eventId, event.id)),
    db.select({ n: count() }).from(eventStaffInvites).where(eq(eventStaffInvites.eventId, event.id)),
  ]);
  if (staff.n + invites.n >= MAX_SCANNERS) {
    throw new AppError("CONFLICT", `An event can have up to ${MAX_SCANNERS} scanners and invitations. Remove one first.`);
  }

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Math.min(now.getTime() + INVITE_TTL_MS, event.endsAt.getTime()));
  const [invite] = await db
    .insert(eventStaffInvites)
    .values({ eventId: event.id, email, tokenHash: hashInviteToken(token), invitedBy: actor.id, expiresAt, createdAt: now })
    .onConflictDoUpdate({
      target: [eventStaffInvites.eventId, eventStaffInvites.email],
      set: { tokenHash: hashInviteToken(token), invitedBy: actor.id, expiresAt, createdAt: now },
    })
    .returning({ id: eventStaffInvites.id });

  try {
    await deps.send(
      scannerInviteMessage({
        to: email,
        organizerName: event.organizerName,
        eventTitle: event.title,
        when: formatEventRange(event.startsAt, event.endsAt, event.timezone),
        expires: `${formatDate(expiresAt, event.timezone)}, ${formatTime(expiresAt, event.timezone)}`,
        url: new URL(`/scanner-invites/${token}`, deps.appUrl).toString(),
      }),
    );
  } catch (error) {
    // They would never hear of it, so don't leave it listed as sent.
    await db.delete(eventStaffInvites).where(eq(eventStaffInvites.id, invite.id));
    throw error;
  }

  await db.insert(auditLogs).values({
    actorId: actor.id,
    action: "event_staff.invited",
    targetType: "event",
    targetId: event.id,
    metadata: { inviteId: invite.id },
  });
}

export async function revokeInvite(db: Db, actorId: string, organizerId: string, inviteId: string): Promise<void> {
  const [invite] = await db
    .delete(eventStaffInvites)
    .where(and(eq(eventStaffInvites.id, inviteId), inArray(eventStaffInvites.eventId, ownEvents(db, organizerId))))
    .returning({ eventId: eventStaffInvites.eventId });
  if (!invite) throw new AppError("NOT_FOUND", "Invitation not found. It may already have been accepted.");
  await db.insert(auditLogs).values({
    actorId,
    action: "event_staff.invite_revoked",
    targetType: "event",
    targetId: invite.eventId,
    metadata: { inviteId },
  });
}

// Takes effect at once: every scan checks event_staff.
export async function removeScanner(db: Db, actorId: string, organizerId: string, staffId: string): Promise<void> {
  const [member] = await db
    .delete(eventStaff)
    .where(and(eq(eventStaff.id, staffId), inArray(eventStaff.eventId, ownEvents(db, organizerId))))
    .returning({ eventId: eventStaff.eventId, userId: eventStaff.userId });
  if (!member) throw new AppError("NOT_FOUND", "Scanner not found.");
  await db.insert(auditLogs).values({
    actorId,
    action: "event_staff.removed",
    targetType: "event",
    targetId: member.eventId,
    metadata: { userId: member.userId },
  });
}

// What the accept page shows about an invitation link, or null if the link is unknown.
export async function getInviteByToken(db: Db, token: string) {
  const [invite] = await db
    .select({
      email: eventStaffInvites.email,
      expiresAt: eventStaffInvites.expiresAt,
      organizerName: organizerProfiles.displayName,
      event: { title: events.title, startsAt: events.startsAt, endsAt: events.endsAt, timezone: events.timezone },
    })
    .from(eventStaffInvites)
    .innerJoin(events, eq(events.id, eventStaffInvites.eventId))
    .innerJoin(organizerProfiles, eq(organizerProfiles.id, events.organizerId))
    .where(eq(eventStaffInvites.tokenHash, hashInviteToken(token)));
  return invite ?? null;
}

// Joins the door team. The link went to one address, so the account accepting it must own that
// address, verified. The invite is used up: the event_staff row is the record from here on.
export async function acceptScannerInvite(db: Db, input: { userId: string; token: string }, now: Date): Promise<{ eventTitle: string }> {
  const [user] = await db.select().from(users).where(eq(users.id, input.userId));
  if (!user?.emailVerified) throw new AppError("FORBIDDEN", "Confirm your email address, then open the link again.");

  return db.transaction(async (tx) => {
    const [invite] = await tx
      .select({
        id: eventStaffInvites.id,
        eventId: eventStaffInvites.eventId,
        email: eventStaffInvites.email,
        invitedBy: eventStaffInvites.invitedBy,
        expiresAt: eventStaffInvites.expiresAt,
        eventTitle: events.title,
      })
      .from(eventStaffInvites)
      .innerJoin(events, eq(events.id, eventStaffInvites.eventId))
      .where(eq(eventStaffInvites.tokenHash, hashInviteToken(input.token)))
      .for("update", { of: eventStaffInvites });
    if (!invite) throw new AppError("NOT_FOUND", "This invitation isn't valid. It may have been used or withdrawn.");
    if (invite.expiresAt <= now) throw new AppError("CONFLICT", "This invitation has expired. Ask the organizer to send a new one.");
    if (invite.email !== user.email) {
      throw new AppError("FORBIDDEN", `This invitation was sent to ${maskEmail(invite.email)}. Sign in with that email to accept it.`);
    }

    await tx
      .insert(eventStaff)
      .values({ eventId: invite.eventId, userId: user.id, role: "scanner", invitedBy: invite.invitedBy })
      .onConflictDoNothing();
    await tx.delete(eventStaffInvites).where(eq(eventStaffInvites.id, invite.id));
    await tx.insert(auditLogs).values({
      actorId: user.id,
      action: "event_staff.joined",
      targetType: "event",
      targetId: invite.eventId,
      metadata: { inviteId: invite.id },
    });
    return { eventTitle: invite.eventTitle };
  });
}
