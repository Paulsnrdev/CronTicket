import { and, asc, desc, eq, ilike, inArray, sql, type SQL } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { eventDecisionMessage, type EmailMessage } from "@/lib/email/templates";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";

const { auditLogs, events, organizerProfiles, ticketTiers } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
type EventStatus = (typeof schema.eventStatus.enumValues)[number];

export const EVENTS_PER_PAGE = 50;

export type EventFilters = { q: string; status: EventStatus | null; page: number };

const likeTerm = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

// Events for review, oldest submission first in the queue; newest first otherwise.
export async function listAdminEvents(db: Db, filters: EventFilters) {
  const conditions: (SQL | undefined)[] = [];
  const q = filters.q.trim();
  if (q) conditions.push(ilike(events.title, likeTerm(q)));
  if (filters.status) conditions.push(eq(events.status, filters.status));
  const rows = await db
    .select({
      id: events.id,
      title: events.title,
      status: events.status,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      timezone: events.timezone,
      isFeatured: events.isFeatured,
      updatedAt: events.updatedAt,
      organizerName: organizerProfiles.displayName,
    })
    .from(events)
    .innerJoin(organizerProfiles, eq(organizerProfiles.id, events.organizerId))
    .where(and(...conditions))
    .orderBy(filters.status === "pending_review" ? asc(events.updatedAt) : desc(events.createdAt), asc(events.id))
    .limit(EVENTS_PER_PAGE + 1)
    .offset((filters.page - 1) * EVENTS_PER_PAGE);
  return { events: rows.slice(0, EVENTS_PER_PAGE), more: rows.length > EVENTS_PER_PAGE };
}

export async function getAdminEvent(db: Db, eventId: string) {
  const [event] = await db
    .select({
      event: events,
      organizer: {
        id: organizerProfiles.id,
        userId: organizerProfiles.userId,
        displayName: organizerProfiles.displayName,
        email: organizerProfiles.email,
        verificationStatus: organizerProfiles.verificationStatus,
      },
    })
    .from(events)
    .innerJoin(organizerProfiles, eq(organizerProfiles.id, events.organizerId))
    .where(eq(events.id, eventId));
  if (!event) return null;
  const tiers = await db
    .select({ id: ticketTiers.id, name: ticketTiers.name, priceMinor: ticketTiers.priceMinor, quantity: ticketTiers.quantity, soldCount: ticketTiers.soldCount, visibility: ticketTiers.visibility })
    .from(ticketTiers)
    .where(eq(ticketTiers.eventId, eventId))
    .orderBy(asc(ticketTiers.sortOrder), asc(ticketTiers.createdAt));
  const history = await db
    .select({ action: auditLogs.action, metadata: auditLogs.metadata, createdAt: auditLogs.createdAt, actorId: auditLogs.actorId })
    .from(auditLogs)
    .where(and(eq(auditLogs.targetType, "event"), eq(auditLogs.targetId, eventId)))
    .orderBy(desc(auditLogs.createdAt))
    .limit(30);
  return { ...event, tiers, history };
}

export type DecisionDeps = { send: (message: EmailMessage) => Promise<void>; appUrl: string };

type Decision =
  | { action: "approve" }
  | { action: "reject"; reason: string }
  | { action: "suspend"; reason: string }
  | { action: "reinstate" };

// Each decision moves the event from one status to the next, guarded in the WHERE clause so two
// admins deciding at once can't both act. The organizer is emailed after the change commits.
const MOVES = {
  approve: { from: ["pending_review"], to: "published", audit: "event.approved", outcome: "approved" },
  reject: { from: ["pending_review"], to: "rejected", audit: "event.rejected", outcome: "rejected" },
  suspend: { from: ["published"], to: "suspended", audit: "event.suspended", outcome: "suspended" },
  reinstate: { from: ["suspended"], to: "published", audit: "event.reinstated", outcome: "reinstated" },
} as const;

const NOT_NOW = {
  approve: "Only events waiting for review can be approved.",
  reject: "Only events waiting for review can be rejected.",
  suspend: "Only live events can be suspended.",
  reinstate: "Only suspended events can be reinstated.",
} as const;

export async function decideEvent(db: Db, deps: DecisionDeps, actorId: string, eventId: string, decision: Decision, now: Date) {
  const move = MOVES[decision.action];
  const reason = "reason" in decision ? decision.reason : null;

  const [event] = await db
    .select({ startsAt: events.startsAt })
    .from(events)
    .where(eq(events.id, eventId));
  if (!event) throw new AppError("NOT_FOUND", "Event not found.");
  if (decision.action === "approve" && event.startsAt <= now) {
    throw new AppError("CONFLICT", "This event's date has passed. Reject it so the organizer can change the date.");
  }

  const changed = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(events)
      .set({
        status: move.to,
        reviewNote: reason,
        // First approval only: publishedAt is when it first went live.
        ...(move.to === "published" ? { publishedAt: sql`coalesce(${events.publishedAt}, ${now.toISOString()}::timestamptz)` } : {}),
        // A suspended event can't stay on the homepage.
        ...(move.to === "suspended" ? { isFeatured: false } : {}),
      })
      .where(and(eq(events.id, eventId), inArray(events.status, [...move.from])))
      .returning({ id: events.id, slug: events.slug, title: events.title, organizerId: events.organizerId });
    if (!row) throw new AppError("CONFLICT", NOT_NOW[decision.action]);
    await tx.insert(auditLogs).values({
      actorId,
      action: move.audit,
      targetType: "event",
      targetId: eventId,
      metadata: reason ? { reason } : {},
    });
    return row;
  });

  const [organizer] = await db
    .select({ displayName: organizerProfiles.displayName, email: organizerProfiles.email, slug: organizerProfiles.slug })
    .from(organizerProfiles)
    .where(eq(organizerProfiles.id, changed.organizerId));
  if (organizer) {
    await deps
      .send(
        eventDecisionMessage({
          to: organizer.email,
          organizerName: organizer.displayName,
          eventTitle: changed.title,
          outcome: move.outcome,
          reason,
          url: new URL(`/organizer/events/${changed.id}`, deps.appUrl).toString(),
        }),
      )
      .catch((error: unknown) => logger.error("Event decision email not sent", { eventId, error: String(error) }));
  }
  return { slug: changed.slug, organizerSlug: organizer?.slug ?? null };
}

// Featured events lead the homepage. Only live events can be featured.
export async function setFeatured(db: Db, actorId: string, eventId: string, featured: boolean) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(events)
      .set({ isFeatured: featured })
      .where(and(eq(events.id, eventId), featured ? eq(events.status, "published") : undefined))
      .returning({ slug: events.slug });
    if (!row) throw new AppError("CONFLICT", "Only live events can be featured.");
    await tx.insert(auditLogs).values({ actorId, action: featured ? "event.featured" : "event.unfeatured", targetType: "event", targetId: eventId });
    return row;
  });
}
