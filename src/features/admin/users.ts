import { and, count, desc, eq, ilike, or, type SQL } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { AppError } from "@/lib/errors";

const { auditLogs, events, orders, organizerProfiles, sessions, tickets, users } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export const USERS_PER_PAGE = 50;

export type UserFilters = { q: string; role: "attendee" | "organizer" | "admin" | null; suspended: boolean; page: number };

// Escapes LIKE wildcards so a search for "50%" means those characters.
const likeTerm = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export async function searchUsers(db: Db, filters: UserFilters) {
  const conditions: (SQL | undefined)[] = [];
  const q = filters.q.trim();
  if (q) conditions.push(or(ilike(users.name, likeTerm(q)), ilike(users.email, likeTerm(q))));
  if (filters.role) conditions.push(eq(users.role, filters.role));
  if (filters.suspended) conditions.push(eq(users.banned, true));

  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      emailVerified: users.emailVerified,
      banned: users.banned,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(and(...conditions))
    .orderBy(desc(users.createdAt), desc(users.id))
    .limit(USERS_PER_PAGE + 1)
    .offset((filters.page - 1) * USERS_PER_PAGE);
  return { users: rows.slice(0, USERS_PER_PAGE), more: rows.length > USERS_PER_PAGE };
}

export async function getUserDetail(db: Db, userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) return null;
  const [[profile], [orderCount], [ticketCount], [sessionCount], history] = await Promise.all([
    db
      .select({ id: organizerProfiles.id, displayName: organizerProfiles.displayName, slug: organizerProfiles.slug, verificationStatus: organizerProfiles.verificationStatus })
      .from(organizerProfiles)
      .where(eq(organizerProfiles.userId, userId)),
    db.select({ n: count() }).from(orders).where(eq(orders.userId, userId)),
    db.select({ n: count() }).from(tickets).where(eq(tickets.ownerUserId, userId)),
    db.select({ n: count() }).from(sessions).where(eq(sessions.userId, userId)),
    db
      .select({ action: auditLogs.action, metadata: auditLogs.metadata, createdAt: auditLogs.createdAt, actorName: users.name })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.actorId))
      .where(and(eq(auditLogs.targetType, "user"), eq(auditLogs.targetId, userId)))
      .orderBy(desc(auditLogs.createdAt))
      .limit(20),
  ]);
  const [eventCount] = profile ? await db.select({ n: count() }).from(events).where(eq(events.organizerId, profile.id)) : [{ n: 0 }];
  return {
    user,
    profile: profile ?? null,
    counts: { orders: orderCount.n, tickets: ticketCount.n, sessions: sessionCount.n, events: eventCount.n },
    history,
  };
}

async function target(db: Db, actorId: string, userId: string) {
  if (actorId === userId) throw new AppError("CONFLICT", "You can't do this to your own account.");
  const [user] = await db.select({ id: users.id, role: users.role, banned: users.banned }).from(users).where(eq(users.id, userId));
  if (!user) throw new AppError("NOT_FOUND", "User not found.");
  return user;
}

// Signs the user out everywhere; Better Auth's admin plugin then refuses their sign-ins while
// they're banned. Their tickets, orders and events are left as they are.
export async function suspendUser(db: Db, actorId: string, userId: string, reason: string): Promise<void> {
  const user = await target(db, actorId, userId);
  if (user.banned) throw new AppError("CONFLICT", "This account is already suspended.");
  if (user.role === "admin") throw new AppError("CONFLICT", "Remove their admin role before suspending them.");
  await db.transaction(async (tx) => {
    await tx.update(users).set({ banned: true, banReason: reason, banExpires: null }).where(eq(users.id, userId));
    await tx.delete(sessions).where(eq(sessions.userId, userId));
    await tx.insert(auditLogs).values({ actorId, action: "user.suspended", targetType: "user", targetId: userId, metadata: { reason } });
  });
}

export async function reactivateUser(db: Db, actorId: string, userId: string): Promise<void> {
  const user = await target(db, actorId, userId);
  if (!user.banned) throw new AppError("CONFLICT", "This account isn't suspended.");
  await db.transaction(async (tx) => {
    await tx.update(users).set({ banned: false, banReason: null, banExpires: null }).where(eq(users.id, userId));
    await tx.insert(auditLogs).values({ actorId, action: "user.reactivated", targetType: "user", targetId: userId });
  });
}

// Grants or removes admin. Organizers keep their role: it comes with their organizer profile,
// and admins can't also be organizers. The last admin can't be removed, so /ocean is never orphaned.
export async function setAdmin(db: Db, actorId: string, userId: string, makeAdmin: boolean): Promise<void> {
  const user = await target(db, actorId, userId);
  if (user.role === "organizer") throw new AppError("CONFLICT", "Organizers can't be admins. Use a separate account.");
  if (user.banned) throw new AppError("CONFLICT", "Reactivate this account first.");
  if (makeAdmin === (user.role === "admin")) throw new AppError("CONFLICT", makeAdmin ? "They're already an admin." : "They aren't an admin.");

  await db.transaction(async (tx) => {
    if (!makeAdmin) {
      // Locks the admin rows so two admins removing each other at once can't leave none.
      const admins = await tx.select({ id: users.id }).from(users).where(eq(users.role, "admin")).for("update");
      if (admins.length <= 1) throw new AppError("CONFLICT", "This is the last admin.");
    }
    await tx.update(users).set({ role: makeAdmin ? "admin" : "attendee" }).where(eq(users.id, userId));
    // A role change takes effect at their next request; signing them out makes it immediate and
    // means a new admin signs in fresh.
    await tx.delete(sessions).where(eq(sessions.userId, userId));
    await tx.insert(auditLogs).values({
      actorId,
      action: makeAdmin ? "user.admin_granted" : "user.admin_removed",
      targetType: "user",
      targetId: userId,
    });
  });
}
