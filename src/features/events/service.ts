import { randomUUID } from "node:crypto";

import { and, eq, inArray, ne, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { utcToZonedInputs, zonedTimeToUtc } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { availableSlug } from "@/lib/slug";

import { parseMapLink } from "./map-link";
import type { EventDetails } from "./schemas";

const { auditLogs, categories, events, ticketTiers } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Drafts and rejected events change freely; live ones within LIVE_LOCKED below. An event in
// review is frozen so the reviewer sees what goes live.
const EDITABLE = new Set(["draft", "rejected", "published"]);

export const LOCKED_MESSAGE: Record<string, string> = {
  pending_review: "This event is waiting for review, so it can't be changed right now. Withdraw it to make changes.",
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

async function checkDetails(db: Db, values: ReturnType<typeof toColumns>, now: Date, checkStart = true) {
  const [category] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.id, values.categoryId), eq(categories.isActive, true)));
  if (!category) throw new AppError("VALIDATION_ERROR", "Choose a category.", { categoryId: ["Choose a category."] });
  if (checkStart && values.startsAt <= now) {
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

// Once tickets have sold, what buyers paid for stays as it was: the date, the place, who pays
// the fee, the refund policy and the age limit. Wording, venue details and links can still be
// corrected. Keys are the wizard's fields; values are the event columns behind them.
export const LIVE_LOCKED = {
  startDate: ["startsAt"],
  startTime: ["startsAt"],
  endDate: ["endsAt"],
  endTime: ["endsAt"],
  timezone: ["timezone"],
  format: ["format"],
  city: ["city"],
  state: ["state"],
  feeBearer: ["feeBearer"],
  refundPolicy: ["refundPolicy"],
  minAge: ["minAge"],
} as const;

const LOCKED_REASON = "This can't change once tickets have sold.";

export async function soldUnits(db: Db, eventId: string): Promise<number> {
  const [row] = await db
    .select({ sold: sql<number>`coalesce(sum(${ticketTiers.soldCount}), 0)::int` })
    .from(ticketTiers)
    .where(eq(ticketTiers.eventId, eventId));
  return row?.sold ?? 0;
}

// Returns what the caller needs to refresh a live event's cached page.
export async function updateEventDetails(
  db: Db,
  organizerId: string,
  eventId: string,
  input: EventDetails,
  now: Date,
): Promise<{ slug: string; live: boolean }> {
  const [event] = await db
    .select()
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.organizerId, organizerId)));
  if (!event) throw new AppError("NOT_FOUND", "Event not found.");
  if (!EDITABLE.has(event.status)) throw new AppError("CONFLICT", LOCKED_MESSAGE[event.status] ?? "This event can't be changed.");

  const values = toColumns(input);
  const live = event.status === "published";
  if (live && (await soldUnits(db, event.id)) > 0) {
    const fields: Record<string, string[]> = {};
    for (const [field, columns] of Object.entries(LIVE_LOCKED)) {
      const changed = columns.some((column) => String(values[column]) !== String(event[column]));
      if (changed) fields[field] = [LOCKED_REASON];
    }
    if (Object.keys(fields).length > 0) {
      throw new AppError("VALIDATION_ERROR", "Tickets have sold, so some details are fixed. Put those back to continue.", fields);
    }
  }
  // A live event that's already under way can still have its wording fixed.
  await checkDetails(db, values, now, !live || values.startsAt.getTime() !== event.startsAt.getTime());

  // The status is checked again in the write, in case the event was submitted in between.
  const updated = await db
    .update(events)
    .set(values)
    .where(and(eq(events.id, eventId), eq(events.organizerId, organizerId), eq(events.status, event.status)))
    .returning({ id: events.id });
  if (updated.length === 0) throw new AppError("CONFLICT", "This event changed while you were editing. Reload and try again.");
  return { slug: event.slug, live };
}

// Publishes a draft (or rejected event, after changes) directly so organizers can go live immediately.
export async function submitEventForReview(
  db: Db,
  actorId: string,
  organizerId: string,
  eventId: string,
  now: Date,
): Promise<{ slug: string }> {
  const [event] = await db
    .select({ id: events.id, slug: events.slug, status: events.status, startsAt: events.startsAt })
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.organizerId, organizerId)));
  if (!event) throw new AppError("NOT_FOUND", "Event not found.");
  if (event.status !== "draft" && event.status !== "rejected") throw new AppError("CONFLICT", "Only drafts and events needing changes can be published.");
  if (event.startsAt <= now) throw new AppError("CONFLICT", "This event's date has passed. Change the date, then publish it.");
  const [visibleTier] = await db
    .select({ id: ticketTiers.id })
    .from(ticketTiers)
    .where(and(eq(ticketTiers.eventId, event.id), ne(ticketTiers.visibility, "hidden")))
    .limit(1);
  if (!visibleTier) throw new AppError("CONFLICT", "Add at least one ticket type buyers can see before publishing.");

  await db.transaction(async (tx) => {
    const moved = await tx
      .update(events)
      .set({
        status: "published",
        reviewNote: null,
        publishedAt: sql`coalesce(${events.publishedAt}, ${now.toISOString()}::timestamptz)`,
      })
      .where(and(eq(events.id, event.id), inArray(events.status, ["draft", "rejected"])))
      .returning({ id: events.id });
    if (moved.length === 0) throw new AppError("CONFLICT", "This event changed in the meantime. Reload and try again.");
    await tx.insert(auditLogs).values({ actorId, action: "event.published", targetType: "event", targetId: event.id });
  });

  return { slug: event.slug };
}

// Deletes an unpublished draft event and its cascade-linked tiers, promo codes, and staff.
export async function deleteEventDraft(db: Db, organizerId: string, eventId: string): Promise<void> {
  const [event] = await db
    .select({ id: events.id, status: events.status })
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.organizerId, organizerId)));
  if (!event) throw new AppError("NOT_FOUND", "Event not found.");
  if (event.status !== "draft" && event.status !== "rejected") {
    throw new AppError("CONFLICT", "Only draft events can be deleted.");
  }

  const deleted = await db
    .delete(events)
    .where(and(eq(events.id, eventId), eq(events.organizerId, organizerId), inArray(events.status, ["draft", "rejected"])))
    .returning({ id: events.id });
  if (deleted.length === 0) throw new AppError("CONFLICT", "This event changed in the meantime. Reload and try again.");
}

// Takes an event back out of review so it can be changed.
export async function withdrawEventFromReview(db: Db, actorId: string, organizerId: string, eventId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const moved = await tx
      .update(events)
      .set({ status: "draft" })
      .where(and(eq(events.id, eventId), eq(events.organizerId, organizerId), eq(events.status, "pending_review")))
      .returning({ id: events.id });
    if (moved.length === 0) throw new AppError("CONFLICT", "This event isn't waiting for review.");
    await tx.insert(auditLogs).values({ actorId, action: "event.withdrawn", targetType: "event", targetId: eventId });
  });
}

export const MAX_WEEKLY_COPIES = 12;

// What a weekly copy takes from the original. Listed rather than spread, so a column added later
// (a status, a counter) isn't copied by accident.
const copiedEvent = (e: typeof events.$inferSelect) => ({
  organizerId: e.organizerId,
  categoryId: e.categoryId,
  title: e.title,
  summary: e.summary,
  description: e.description,
  timezone: e.timezone,
  format: e.format,
  venueName: e.venueName,
  address: e.address,
  city: e.city,
  state: e.state,
  country: e.country,
  latitude: e.latitude,
  longitude: e.longitude,
  onlineUrl: e.onlineUrl,
  bannerUrl: e.bannerUrl,
  gallery: e.gallery,
  faqs: e.faqs,
  currency: e.currency,
  feeBearer: e.feeBearer,
  refundPolicy: e.refundPolicy,
  minAge: e.minAge,
});

const copiedTier = (t: typeof ticketTiers.$inferSelect) => ({
  name: t.name,
  description: t.description,
  priceMinor: t.priceMinor,
  quantity: t.quantity,
  ticketsPerUnit: t.ticketsPerUnit,
  minPerOrder: t.minPerOrder,
  maxPerOrder: t.maxPerOrder,
  visibility: t.visibility,
  presalePasswordHash: t.presalePasswordHash,
  isTransferable: t.isTransferable,
  sortOrder: t.sortOrder,
});

// The same local time `weeks` later on the event's clock, so a copy across a daylight-saving
// change (London) still starts at 8pm rather than an hour off.
function weeksLater(moment: Date, weeks: number, timeZone: string): Date {
  const { date, time } = utcToZonedInputs(moment, timeZone);
  const [year, month, day] = date.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1, day + weeks * 7)).toISOString().slice(0, 10);
  return zonedTimeToUtc(target, time, timeZone);
}

// "Repeat weekly": copies the event and its ticket types to the following weeks as drafts, all
// linked by a series id. Each copy has its own stock, attendees and payouts. A week that already
// has an event in the series is skipped, so running it twice doesn't double up.
export async function copyEventWeekly(db: Db, organizerId: string, eventId: string, weeks: number): Promise<number> {
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > MAX_WEEKLY_COPIES) {
    throw new AppError("VALIDATION_ERROR", `Choose between 1 and ${MAX_WEEKLY_COPIES} weeks.`);
  }
  return db.transaction(async (tx) => {
    const [source] = await tx
      .select()
      .from(events)
      .where(and(eq(events.id, eventId), eq(events.organizerId, organizerId)))
      .for("update");
    if (!source) throw new AppError("NOT_FOUND", "Event not found.");
    if (source.status === "cancelled" || source.status === "suspended") throw new AppError("CONFLICT", LOCKED_MESSAGE[source.status]);

    const seriesId = source.seriesId ?? randomUUID();
    if (!source.seriesId) await tx.update(events).set({ seriesId }).where(eq(events.id, source.id));
    const taken = new Set(
      (await tx.select({ startsAt: events.startsAt }).from(events).where(eq(events.seriesId, seriesId))).map((e) => e.startsAt.getTime()),
    );
    const tiers = await tx.select().from(ticketTiers).where(eq(ticketTiers.eventId, source.id));

    let created = 0;
    for (let week = 1; week <= weeks; week++) {
      const shift = (date: Date | null) => (date ? weeksLater(date, week, source.timezone) : null);
      const startsAt = weeksLater(source.startsAt, week, source.timezone);
      if (taken.has(startsAt.getTime())) continue;

      const day = utcToZonedInputs(startsAt, source.timezone).date;
      const slug = await availableSlug(`${source.title} ${day}`, "event", async (candidate) => {
        const [found] = await tx.select({ id: events.id }).from(events).where(eq(events.slug, candidate)).limit(1);
        return Boolean(found);
      });
      const [copy] = await tx
        .insert(events)
        .values({ ...copiedEvent(source), seriesId, slug, startsAt, endsAt: weeksLater(source.endsAt, week, source.timezone) })
        .returning({ id: events.id });
      if (tiers.length > 0) {
        await tx.insert(ticketTiers).values(
          tiers.map((tier) => ({
            ...copiedTier(tier),
            eventId: copy.id,
            salesStartAt: shift(tier.salesStartAt),
            salesEndAt: shift(tier.salesEndAt),
          })),
        );
      }
      created++;
    }
    return created;
  });
}
