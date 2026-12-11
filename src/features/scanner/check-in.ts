import { and, asc, count, eq, exists, gt, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import type { Role } from "@/server/access";
import { verifyTicketToken } from "@/lib/ticket-token";

const { checkIns, events, eventStaff, organizerProfiles, tickets, ticketTiers, users } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export type Scanner = { id: string; role: Role };

// The events list stays useful for a day after an event ends (late entries, a last look at the count).
const RECENT_MS = 24 * 60 * 60 * 1000;

// The event's own organizer, a scanner assigned to it, or an admin. Checked on every scan, so a
// removed scanner is locked out at once. Null when the user may not scan it (shown as a 404).
export async function scannableEvent(db: Db, scanner: Scanner, eventId: string) {
  const allowed =
    scanner.role === "admin"
      ? undefined
      : or(
          eq(organizerProfiles.userId, scanner.id),
          exists(
            db
              .select({ id: eventStaff.id })
              .from(eventStaff)
              .where(and(eq(eventStaff.eventId, events.id), eq(eventStaff.userId, scanner.id))),
          ),
        );
  const [event] = await db
    .select({ id: events.id, title: events.title, startsAt: events.startsAt, endsAt: events.endsAt, timezone: events.timezone })
    .from(events)
    .innerJoin(organizerProfiles, eq(organizerProfiles.id, events.organizerId))
    .where(and(eq(events.id, eventId), allowed));
  return event ?? null;
}

// Published events the user organizes or scans for, from today on, soonest first.
export async function listScannableEvents(db: Db, userId: string, now: Date) {
  return db
    .select({
      id: events.id,
      title: events.title,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      timezone: events.timezone,
      isOrganizer: sql<boolean>`${organizerProfiles.userId} = ${userId}`,
    })
    .from(events)
    .innerJoin(organizerProfiles, eq(organizerProfiles.id, events.organizerId))
    .leftJoin(eventStaff, and(eq(eventStaff.eventId, events.id), eq(eventStaff.userId, userId)))
    .where(
      and(
        eq(events.status, "published"),
        gt(events.endsAt, new Date(now.getTime() - RECENT_MS)),
        or(eq(organizerProfiles.userId, userId), isNotNull(eventStaff.id)),
      ),
    )
    .orderBy(asc(events.startsAt))
    .limit(50);
}

export type ScanInput = { method: "qr"; token: string } | { method: "manual"; code: string };

type TicketInfo = { holderName: string; tierName: string; code: string };

export type ScanResult =
  | { result: "admitted"; ticket: TicketInfo; checkedInAt: Date }
  | { result: "already_used"; ticket: TicketInfo; checkedInAt: Date; checkedInBy: string | null }
  | { result: "cancelled"; ticket: TicketInfo; reason: string }
  | { result: "wrong_event"; eventTitle: string }
  | { result: "invalid"; reason: string };

// What a scanner typed: codes are shown in groups and read aloud, so spaces, dashes and case don't matter.
export const normalizeCode = (code: string) => code.toUpperCase().replace(/[\s-]/g, "");

// Checks a ticket in. The ticket is claimed with one conditional update (still valid, not yet
// checked in), so two gates scanning the same ticket at once admit it exactly once. Every attempt,
// admitted or not, is recorded with who scanned it. The caller has already checked scanner access.
export async function checkIn(
  db: Db,
  secret: string,
  scanner: { id: string },
  eventId: string,
  input: ScanInput,
  now: Date,
): Promise<ScanResult> {
  const record = (result: (typeof schema.checkInResult.enumValues)[number], ticketId: string | null) =>
    db.insert(checkIns).values({ ticketId, eventId, scannedBy: scanner.id, method: input.method, result, createdAt: now });

  // A QR code we didn't sign, or one that was altered, names no ticket at all.
  const token = input.method === "qr" ? verifyTicketToken(input.token, secret) : null;
  if (input.method === "qr" && !token) {
    await record("invalid", null);
    return { result: "invalid", reason: "This isn't a CronTicket ticket, or the code is damaged." };
  }

  const [ticket] = await db
    .select({
      id: tickets.id,
      eventId: tickets.eventId,
      tokenVersion: tickets.tokenVersion,
      status: tickets.status,
      holderName: tickets.holderName,
      tierName: ticketTiers.name,
      code: tickets.code,
      eventTitle: events.title,
    })
    .from(tickets)
    .innerJoin(ticketTiers, eq(ticketTiers.id, tickets.tierId))
    .innerJoin(events, eq(events.id, tickets.eventId))
    .where(token ? eq(tickets.id, token.ticketId) : eq(tickets.code, input.method === "manual" ? normalizeCode(input.code) : ""));

  if (!ticket) {
    await record("invalid", null);
    return { result: "invalid", reason: "No ticket has this code. Check it and try again." };
  }
  if (ticket.eventId !== eventId) {
    await record("wrong_event", ticket.id);
    return { result: "wrong_event", eventTitle: ticket.eventTitle };
  }
  const info: TicketInfo = { holderName: ticket.holderName, tierName: ticket.tierName, code: ticket.code };
  if (token && token.tokenVersion !== ticket.tokenVersion) {
    await record("invalid", ticket.id);
    return { result: "invalid", reason: "This QR code was replaced, usually because the ticket was transferred. Ask for the current one." };
  }

  return db.transaction(async (tx): Promise<ScanResult> => {
    const [admitted] = await tx
      .update(tickets)
      .set({ checkedInAt: now, checkedInBy: scanner.id })
      .where(and(eq(tickets.id, ticket.id), eq(tickets.status, "valid"), isNull(tickets.checkedInAt)))
      .returning({ checkedInAt: tickets.checkedInAt });
    if (admitted?.checkedInAt) {
      await tx.insert(checkIns).values({ ticketId: ticket.id, eventId, scannedBy: scanner.id, method: input.method, result: "admitted", createdAt: now });
      return { result: "admitted", ticket: info, checkedInAt: admitted.checkedInAt };
    }

    // Not claimed: read why, as it stands now.
    const [current] = await tx
      .select({ status: tickets.status, checkedInAt: tickets.checkedInAt, checkedInBy: users.name })
      .from(tickets)
      .leftJoin(users, eq(users.id, tickets.checkedInBy))
      .where(eq(tickets.id, ticket.id));
    if (current?.status === "valid" && current.checkedInAt) {
      await tx.insert(checkIns).values({ ticketId: ticket.id, eventId, scannedBy: scanner.id, method: input.method, result: "already_used", createdAt: now });
      return { result: "already_used", ticket: info, checkedInAt: current.checkedInAt, checkedInBy: current.checkedInBy };
    }
    await tx.insert(checkIns).values({ ticketId: ticket.id, eventId, scannedBy: scanner.id, method: input.method, result: "cancelled", createdAt: now });
    return {
      result: "cancelled",
      ticket: info,
      reason: current?.status === "refunded" ? "This ticket was refunded." : "This ticket was cancelled.",
    };
  });
}

// Checked in vs. tickets that can still get in (valid ones), for the counter on the scanner.
export async function checkInStats(db: Db, eventId: string) {
  const [row] = await db
    .select({ total: count(), checkedIn: count(tickets.checkedInAt) })
    .from(tickets)
    .where(and(eq(tickets.eventId, eventId), eq(tickets.status, "valid")));
  return { total: row?.total ?? 0, checkedIn: row?.checkedIn ?? 0 };
}
