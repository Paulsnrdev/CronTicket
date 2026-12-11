import { and, asc, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";

const { events, eventStaff, eventStaffInvites, users } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Whether the user is on any event's door team, to show them the way to the scanner.
export async function isOnDoorTeam(db: Db, userId: string): Promise<boolean> {
  const [row] = await db.select({ id: eventStaff.id }).from(eventStaff).where(eq(eventStaff.userId, userId)).limit(1);
  return Boolean(row);
}

// The event's door team and open invitations, scoped to the organizer through the event.
export async function listEventScanners(db: Db, organizerId: string, eventId: string) {
  const owned = and(eq(events.id, eventId), eq(events.organizerId, organizerId));
  const [staff, invites] = await Promise.all([
    db
      .select({ id: eventStaff.id, name: users.name, email: users.email, createdAt: eventStaff.createdAt })
      .from(eventStaff)
      .innerJoin(events, eq(events.id, eventStaff.eventId))
      .innerJoin(users, eq(users.id, eventStaff.userId))
      .where(owned)
      .orderBy(asc(users.name)),
    db
      .select({ id: eventStaffInvites.id, email: eventStaffInvites.email, expiresAt: eventStaffInvites.expiresAt })
      .from(eventStaffInvites)
      .innerJoin(events, eq(events.id, eventStaffInvites.eventId))
      .where(owned)
      .orderBy(asc(eventStaffInvites.email)),
  ]);
  return { staff, invites };
}
