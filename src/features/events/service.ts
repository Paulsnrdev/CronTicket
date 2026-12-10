import { and, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { zonedTimeToUtc } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { availableSlug } from "@/lib/slug";

import { parseMapLink } from "./map-link";
import type { EventDetails } from "./schemas";

const { categories, events } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Until the publish rules land with ticket setup, only events nobody can see yet are editable.
const EDITABLE = new Set(["draft", "rejected"]);

const LOCKED_MESSAGE: Record<string, string> = {
  pending_review: "This event is waiting for review, so it can't be changed right now.",
  published: "This event is live. Changes to live events aren't available yet.",
  suspended: "This event has been suspended. Contact support to change it.",
  cancelled: "This event was cancelled and can't be changed.",
};

// The wizard's fields as event columns. Fields for the format not chosen are cleared, so
// switching an event from in person to online leaves no stale venue behind.
function toColumns(input: EventDetails) {
  const physical = input.format === "physical";
  const pin = physical && input.mapLink ? parseMapLink(input.mapLink) : null;
  return {
    title: input.title,
    categoryId: input.categoryId,
    summary: input.summary,
    description: input.description,
    startsAt: zonedTimeToUtc(input.startDate, input.startTime, input.timezone),
    endsAt: zonedTimeToUtc(input.endDate, input.endTime, input.timezone),
    timezone: input.timezone,
    format: input.format,
    venueName: physical ? input.venueName : null,
    address: physical ? input.address : null,
    city: physical ? input.city : null,
    state: physical ? input.state || null : null,
    latitude: pin?.latitude ?? null,
    longitude: pin?.longitude ?? null,
    onlineUrl: physical ? null : input.onlineUrl,
    feeBearer: input.feeBearer,
    refundPolicy: input.refundPolicy,
    minAge: input.minAge ? Number(input.minAge) : null,
  };
}

async function checkDetails(db: Db, values: ReturnType<typeof toColumns>, now: Date) {
  const [category] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.id, values.categoryId), eq(categories.isActive, true)));
  if (!category) throw new AppError("VALIDATION_ERROR", "Choose a category.", { categoryId: ["Choose a category."] });
  if (values.startsAt <= now) {
    throw new AppError("VALIDATION_ERROR", "The event must start in the future.", { startDate: ["Choose a date and time in the future."] });
  }
}

// A new event starts as a draft that only its organizer can see.
export async function createEventDraft(db: Db, organizerId: string, input: EventDetails, now: Date): Promise<{ id: string }> {
  const values = toColumns(input);
  await checkDetails(db, values, now);
  const slug = await availableSlug(input.title, "event", async (candidate) => {
    const [taken] = await db.select({ id: events.id }).from(events).where(eq(events.slug, candidate)).limit(1);
    return Boolean(taken);
  });
  const [event] = await db.insert(events).values({ ...values, organizerId, slug }).returning({ id: events.id });
  return event;
}

export async function updateEventDetails(db: Db, organizerId: string, eventId: string, input: EventDetails, now: Date): Promise<void> {
  const [event] = await db
    .select({ status: events.status })
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.organizerId, organizerId)));
  if (!event) throw new AppError("NOT_FOUND", "Event not found.");
  if (!EDITABLE.has(event.status)) throw new AppError("CONFLICT", LOCKED_MESSAGE[event.status] ?? "This event can't be changed.");

  const values = toColumns(input);
  await checkDetails(db, values, now);
  // The status is checked again in the write, in case the event was submitted in between.
  const updated = await db
    .update(events)
    .set(values)
    .where(and(eq(events.id, eventId), eq(events.organizerId, organizerId), eq(events.status, event.status)))
    .returning({ id: events.id });
  if (updated.length === 0) throw new AppError("CONFLICT", "This event changed while you were editing. Reload and try again.");
}
