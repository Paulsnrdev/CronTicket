// Database reads for the public pages. They take `db` and `now` as arguments so tests can run
// them against PGlite; queries.ts wraps them with caching for the app.
import { and, asc, count, desc, eq, gt, inArray, lt, lte, ne, or, sql, type SQL } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";

import { summarizeEvent, tierStatus, type TierForSummary, type TierStatus, type TierSummary } from "./badges";
import { dateRange, PAGE_SIZE, priceRangeKobo, type EventFilters } from "./filters";

const { categories, events, organizerProfiles, ticketTiers } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const cardColumns = {
  id: events.id,
  slug: events.slug,
  title: events.title,
  status: events.status,
  startsAt: events.startsAt,
  endsAt: events.endsAt,
  timezone: events.timezone,
  format: events.format,
  venueName: events.venueName,
  city: events.city,
  state: events.state,
  bannerUrl: events.bannerUrl,
  currency: events.currency,
  isFeatured: events.isFeatured,
  categoryName: categories.name,
  categorySlug: categories.slug,
  organizerName: organizerProfiles.displayName,
  organizerSlug: organizerProfiles.slug,
  organizerVerified: sql<boolean>`${organizerProfiles.verificationStatus} = 'verified'`,
};

const tierColumns = {
  eventId: ticketTiers.eventId,
  priceMinor: ticketTiers.priceMinor,
  quantity: ticketTiers.quantity,
  soldCount: ticketTiers.soldCount,
  visibility: ticketTiers.visibility,
  salesStartAt: ticketTiers.salesStartAt,
  salesEndAt: ticketTiers.salesEndAt,
};

const cardQuery = (db: Db) =>
  db
    .select(cardColumns)
    .from(events)
    .innerJoin(categories, eq(categories.id, events.categoryId))
    .innerJoin(organizerProfiles, eq(organizerProfiles.id, events.organizerId))
    .$dynamic();

type CardRow = Awaited<ReturnType<typeof cardQuery>>[number];
export type EventCard = CardRow & TierSummary;

// Adds price and badges to each row, from one tier query for the whole list.
async function toCards(db: Db, rows: CardRow[], now: Date): Promise<EventCard[]> {
  if (rows.length === 0) return [];
  const tiers = await db
    .select(tierColumns)
    .from(ticketTiers)
    .where(and(inArray(ticketTiers.eventId, rows.map((r) => r.id)), ne(ticketTiers.visibility, "hidden")));

  const byEvent = Map.groupBy(tiers, (t) => t.eventId);
  return rows.map((row) => ({ ...row, ...summarizeEvent(row, byEvent.get(row.id) ?? [], now) }));
}

// Published and not over yet. Cancelled and draft events never appear in listings.
const isUpcoming = (now: Date) => and(eq(events.status, "published"), gt(events.endsAt, now));

const publicTierExists = (condition: SQL) =>
  sql`exists (select 1 from ${ticketTiers} where ${ticketTiers.eventId} = ${events.id} and ${ticketTiers.visibility} = 'public' and ${condition})`;

const isFreeEvent = and(publicTierExists(sql`true`), sql`not ${publicTierExists(sql`${ticketTiers.priceMinor} > 0`)}`);

async function listCards(db: Db, now: Date, where: SQL | undefined, limit: number) {
  const rows = await cardQuery(db)
    .where(and(isUpcoming(now), where))
    .orderBy(asc(events.startsAt), asc(events.id))
    .limit(limit);
  return toCards(db, rows, now);
}

// Homepage sections show one row (4 cards on desktop) and link to the full list: more cards made
// the page measurably heavier to load and hydrate on mid-range phones.
const HOME_ROW = 4;

export const featuredEvents = (db: Db, now: Date, limit = HOME_ROW) => listCards(db, now, eq(events.isFeatured, true), limit);

export const upcomingEvents = (db: Db, now: Date, limit = HOME_ROW) => listCards(db, now, undefined, limit);

export const freeEvents = (db: Db, now: Date, limit = HOME_ROW) => listCards(db, now, isFreeEvent, limit);

export const eventsInCity = (db: Db, city: string, now: Date, limit = HOME_ROW) =>
  listCards(db, now, sql`lower(${events.city}) = lower(${city})`, limit);

// Keeps the order of `ids` (e.g. most viewed first) and skips any that aren't listed publicly.
export async function eventsByIds(db: Db, ids: string[], now: Date): Promise<EventCard[]> {
  if (ids.length === 0) return [];
  const cards = await listCards(db, now, inArray(events.id, ids), ids.length);
  const byId = new Map(cards.map((c) => [c.id, c]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

// "afro beat" → "afro:* & beat:*", so partly typed words still match. Only letters and digits
// are kept, which also keeps user input out of tsquery syntax.
export function prefixQuery(q: string): string | null {
  const words = q.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.slice(0, 8);
  return words?.length ? words.map((w) => `${w}:*`).join(" & ") : null;
}

export async function searchEvents(db: Db, filters: EventFilters, now: Date) {
  const conditions: (SQL | undefined)[] = [isUpcoming(now)];
  const tsQuery = filters.q ? prefixQuery(filters.q) : null;

  if (filters.q && tsQuery) {
    // Full-text match on title/summary/venue, or a fuzzy title match for typos ("afrobits").
    conditions.push(
      or(
        sql`${events.search} @@ to_tsquery('english', ${tsQuery})`,
        sql`${filters.q} <% ${events.title}`,
      ),
    );
  }
  if (filters.city) conditions.push(sql`lower(${events.city}) = lower(${filters.city})`);
  if (filters.state) conditions.push(sql`lower(${events.state}) = lower(${filters.state})`);
  if (filters.category) {
    conditions.push(sql`${events.categoryId} = (select ${categories.id} from ${categories} where ${categories.slug} = ${filters.category})`);
  }
  if (filters.format) conditions.push(eq(events.format, filters.format));

  const range = dateRange(filters, now);
  // Column comparisons (not raw sql) so the driver gets dates encoded as timestamps.
  if (range) conditions.push(and(lt(events.startsAt, range.end), gt(events.endsAt, range.start)));

  if (filters.price === "free") conditions.push(isFreeEvent);
  if (filters.price === "paid") conditions.push(publicTierExists(sql`${ticketTiers.priceMinor} > 0`));
  // At least one public ticket priced inside the range.
  const { min, max } = priceRangeKobo(filters);
  if (min !== undefined || max !== undefined) {
    conditions.push(
      publicTierExists(
        sql`${ticketTiers.priceMinor} between ${min ?? 0} and ${max ?? Number.MAX_SAFE_INTEGER}`,
      ),
    );
  }

  const where = and(...conditions);
  const order = tsQuery
    ? [desc(sql`ts_rank(${events.search}, to_tsquery('english', ${tsQuery}))`), asc(events.startsAt), asc(events.id)]
    : [asc(events.startsAt), asc(events.id)];

  const [rows, [{ total }]] = await Promise.all([
    cardQuery(db)
      .where(where)
      .orderBy(...order)
      .limit(PAGE_SIZE)
      .offset((filters.page - 1) * PAGE_SIZE),
    db.select({ total: count() }).from(events).where(where),
  ]);
  return { events: await toCards(db, rows, now), total };
}

export async function relatedEvents(db: Db, event: { id: string; categorySlug: string }, now: Date, limit = 4) {
  return listCards(db, now, and(ne(events.id, event.id), eq(categories.slug, event.categorySlug)), limit);
}

export type TierDetail = TierForSummary & {
  id: string;
  name: string;
  description: string | null;
  ticketsPerUnit: number;
  minPerOrder: number;
  maxPerOrder: number;
  status: TierStatus;
};

// Published or cancelled (ticket holders still need the page). Anything else is not public.
export function getPublicEvent(db: Db, slug: string, now: Date) {
  return loadEvent(db, and(eq(events.slug, slug), inArray(events.status, ["published", "cancelled"])), now);
}

// An organizer's own event as the public page would show it, whatever its status.
export function getEventPreview(db: Db, organizerId: string, eventId: string, now: Date) {
  return loadEvent(db, and(eq(events.id, eventId), eq(events.organizerId, organizerId)), now);
}

async function loadEvent(db: Db, which: SQL | undefined, now: Date) {
  const [row] = await db
    .select({
      ...cardColumns,
      categoryId: events.categoryId,
      summary: events.summary,
      description: events.description,
      address: events.address,
      country: events.country,
      latitude: events.latitude,
      longitude: events.longitude,
      gallery: events.gallery,
      faqs: events.faqs,
      refundPolicy: events.refundPolicy,
      minAge: events.minAge,
      updatedAt: events.updatedAt,
      organizerDescription: organizerProfiles.description,
      organizerLogoUrl: organizerProfiles.logoUrl,
    })
    .from(events)
    .innerJoin(categories, eq(categories.id, events.categoryId))
    .innerJoin(organizerProfiles, eq(organizerProfiles.id, events.organizerId))
    .where(which)
    .limit(1);
  if (!row) return null;

  const tierRows = await db
    .select({
      id: ticketTiers.id,
      name: ticketTiers.name,
      description: ticketTiers.description,
      priceMinor: ticketTiers.priceMinor,
      quantity: ticketTiers.quantity,
      soldCount: ticketTiers.soldCount,
      ticketsPerUnit: ticketTiers.ticketsPerUnit,
      minPerOrder: ticketTiers.minPerOrder,
      maxPerOrder: ticketTiers.maxPerOrder,
      visibility: ticketTiers.visibility,
      salesStartAt: ticketTiers.salesStartAt,
      salesEndAt: ticketTiers.salesEndAt,
    })
    .from(ticketTiers)
    .where(and(eq(ticketTiers.eventId, row.id), ne(ticketTiers.visibility, "hidden")))
    .orderBy(asc(ticketTiers.sortOrder), asc(ticketTiers.priceMinor));

  const tiers: TierDetail[] = tierRows.map((tier) => ({ ...tier, status: tierStatus(tier, now) }));
  return { ...row, ...summarizeEvent(row, tiers, now), tiers };
}

export type PublicEvent = NonNullable<Awaited<ReturnType<typeof getPublicEvent>>>;

// Contact details stay private: the public profile shows only what the organizer wrote for it.
export async function getOrganizerPage(db: Db, slug: string, now: Date) {
  const [organizer] = await db
    .select({
      id: organizerProfiles.id,
      slug: organizerProfiles.slug,
      displayName: organizerProfiles.displayName,
      description: organizerProfiles.description,
      logoUrl: organizerProfiles.logoUrl,
      verified: sql<boolean>`${organizerProfiles.verificationStatus} = 'verified'`,
      createdAt: organizerProfiles.createdAt,
    })
    .from(organizerProfiles)
    .where(eq(organizerProfiles.slug, slug))
    .limit(1);
  if (!organizer) return null;

  const ownEvents = eq(events.organizerId, organizer.id);
  const [upcoming, pastRows] = await Promise.all([
    listCards(db, now, ownEvents, 24),
    cardQuery(db)
      .where(and(ownEvents, eq(events.status, "published"), lte(events.endsAt, now)))
      .orderBy(desc(events.startsAt))
      .limit(6),
  ]);
  return { organizer, upcoming, past: await toCards(db, pastRows, now) };
}

export async function listCategories(db: Db) {
  return db
    .select({ slug: categories.slug, name: categories.name })
    .from(categories)
    .where(eq(categories.isActive, true))
    .orderBy(asc(categories.sortOrder), asc(categories.name));
}

// Verified organizers with the most upcoming events.
export async function featuredOrganizers(db: Db, now: Date, limit = 6) {
  const upcomingCount = count(events.id);
  return db
    .select({
      slug: organizerProfiles.slug,
      displayName: organizerProfiles.displayName,
      logoUrl: organizerProfiles.logoUrl,
      upcomingCount,
    })
    .from(organizerProfiles)
    .innerJoin(events, and(eq(events.organizerId, organizerProfiles.id), isUpcoming(now)))
    .where(eq(organizerProfiles.verificationStatus, "verified"))
    .groupBy(organizerProfiles.id)
    .orderBy(desc(upcomingCount), asc(organizerProfiles.displayName))
    .limit(limit);
}

export async function sitemapEntries(db: Db) {
  const [eventRows, organizerRows] = await Promise.all([
    db
      .select({ slug: events.slug, updatedAt: events.updatedAt })
      .from(events)
      .where(eq(events.status, "published")),
    db
      .selectDistinct({ slug: organizerProfiles.slug, updatedAt: organizerProfiles.updatedAt })
      .from(organizerProfiles)
      .innerJoin(events, and(eq(events.organizerId, organizerProfiles.id), eq(events.status, "published"))),
  ]);
  return { events: eventRows, organizers: organizerRows };
}
