import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { utcToZonedInputs } from "@/lib/dates";

import type { EventDetailsInput } from "./schemas";

const { categories, events, ticketTiers } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export async function listEventCategories(db: Db) {
  return db
    .select({ id: categories.id, name: categories.name })
    .from(categories)
    .where(eq(categories.isActive, true))
    .orderBy(asc(categories.sortOrder), asc(categories.name));
}

// All of an organizer's events with how many tickets have sold, newest date first.
export async function listOrganizerEvents(db: Db, organizerId: string) {
  return db
    .select({
      id: events.id,
      title: events.title,
      status: events.status,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      timezone: events.timezone,
      format: events.format,
      city: events.city,
      sold: sql<number>`coalesce(sum(${ticketTiers.soldCount}), 0)::int`,
      capacity: sql<number>`coalesce(sum(${ticketTiers.quantity}), 0)::int`,
    })
    .from(events)
    .leftJoin(ticketTiers, eq(ticketTiers.eventId, events.id))
    .where(eq(events.organizerId, organizerId))
    .groupBy(events.id)
    .orderBy(desc(events.startsAt));
}

// One of the organizer's own events; anyone else's is the same as no event.
export async function getOrganizerEvent(db: Db, organizerId: string, eventId: string) {
  const [event] = await db
    .select()
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.organizerId, organizerId)));
  return event ?? null;
}

// The other dates of a weekly series, soonest first.
export async function listSeriesEvents(db: Db, organizerId: string, seriesId: string, exceptId: string) {
  return db
    .select({ id: events.id, status: events.status, startsAt: events.startsAt, endsAt: events.endsAt, timezone: events.timezone })
    .from(events)
    .where(and(eq(events.organizerId, organizerId), eq(events.seriesId, seriesId), ne(events.id, exceptId)))
    .orderBy(asc(events.startsAt));
}

type EventRow = NonNullable<Awaited<ReturnType<typeof getOrganizerEvent>>>;

// An event as the wizard's fields, for editing.
export function toDetailsInput(event: EventRow): EventDetailsInput {
  const start = utcToZonedInputs(event.startsAt, event.timezone);
  const end = utcToZonedInputs(event.endsAt, event.timezone);
  return {
    title: event.title,
    categoryId: event.categoryId,
    summary: event.summary,
    description: event.description,
    startDate: start.date,
    startTime: start.time,
    endDate: end.date,
    endTime: end.time,
    timezone: event.timezone,
    format: event.format,
    venueName: event.venueName ?? "",
    address: event.address ?? "",
    city: event.city ?? "",
    state: (event.state ?? "") as EventDetailsInput["state"],
    mapLink:
      event.latitude !== null && event.longitude !== null
        ? `https://www.google.com/maps/search/?api=1&query=${event.latitude},${event.longitude}`
        : "",
    onlineUrl: event.onlineUrl ?? "",
    feeBearer: event.feeBearer,
    refundPolicy: event.refundPolicy,
    minAge: (event.minAge ? String(event.minAge) : "") as EventDetailsInput["minAge"],
  };
}
