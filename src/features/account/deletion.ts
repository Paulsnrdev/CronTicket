import { and, eq, gt } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { SUPPORT_EMAIL } from "@/lib/site";

const { checkIns, events, organizerProfiles, tickets, users } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Why a buyer can't delete their own account right now, or null if they can. Better Auth's
// delete-user endpoint calls this first (server/auth.ts). Deleting keeps orders, payments and
// tickets for the records; they just stop pointing at an account.
// - Organizers and admins have money, events or staff duties attached: support closes those.
// - Anyone who has scanned tickets stays on the check-in record (check_ins.scanned_by restricts).
// - Valid tickets for events still to come would be lost with the account.
export async function accountDeletionBlocker(db: Db, userId: string, now: Date): Promise<string | null> {
  const [user] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId));
  if (!user) return "Account not found.";

  const [organizer] = await db.select({ id: organizerProfiles.id }).from(organizerProfiles).where(eq(organizerProfiles.userId, userId)).limit(1);
  if (user.role !== "attendee" || organizer) {
    return `Organizer and admin accounts can't be deleted here. Email ${SUPPORT_EMAIL} and we'll close it for you.`;
  }

  const [scan] = await db.select({ id: checkIns.id }).from(checkIns).where(eq(checkIns.scannedBy, userId)).limit(1);
  if (scan) {
    return `You've checked guests in at an event, so your account is part of its records. Email ${SUPPORT_EMAIL} to close it.`;
  }

  const [upcoming] = await db
    .select({ id: tickets.id })
    .from(tickets)
    .innerJoin(events, eq(events.id, tickets.eventId))
    .where(and(eq(tickets.ownerUserId, userId), eq(tickets.status, "valid"), gt(events.endsAt, now)))
    .limit(1);
  if (upcoming) {
    return "You have tickets for events that haven't happened yet, and they'd be lost with your account. Delete it after the events, or transfer the tickets first.";
  }

  return null;
}
