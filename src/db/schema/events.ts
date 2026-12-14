import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { createdAt, id, money, timestamps, tsvector } from "./columns";
import { organizerProfiles } from "./organizers";

export const categories = pgTable("categories", {
  id: id(),
  slug: text().notNull().unique(),
  name: text().notNull(),
  sortOrder: integer().notNull().default(0),
  isActive: boolean().notNull().default(true),
});

export const eventStatus = pgEnum("event_status", [
  "draft",
  "pending_review",
  "published",
  "rejected",
  "suspended",
  "cancelled",
]);

export const eventFormat = pgEnum("event_format", ["physical", "online"]);

// Who pays the platform commission: added at checkout, or taken from the organizer's share.
// The buyer always pays the payment processing fee.
export const feeBearer = pgEnum("fee_bearer", ["buyer", "organizer"]);

// Chosen by the organizer and shown before purchase. Fees are never refunded under either;
// a cancelled event is always refunded.
export const refundPolicy = pgEnum("refund_policy", ["no_refunds", "until_7_days"]);

export type EventFaq = { question: string; answer: string };

export const events = pgTable(
  "events",
  {
    id: id(),
    organizerId: uuid()
      .notNull()
      .references(() => organizerProfiles.id, { onDelete: "restrict" }),
    categoryId: uuid()
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    // Shared by every date of a recurring event; each date is its own event row.
    seriesId: uuid(),
    slug: text().notNull().unique(),
    title: text().notNull(),
    summary: text().notNull(),
    description: text().notNull(),
    status: eventStatus().notNull().default("draft"),
    startsAt: timestamp({ withTimezone: true }).notNull(),
    endsAt: timestamp({ withTimezone: true }).notNull(),
    timezone: text().notNull().default("Africa/Lagos"),
    format: eventFormat().notNull(),
    venueName: text(),
    address: text(),
    city: text(),
    state: text(),
    country: char({ length: 2 }).notNull().default("NG"),
    latitude: doublePrecision(),
    longitude: doublePrecision(),
    // Only shown to ticket holders.
    onlineUrl: text(),
    bannerUrl: text(),
    // A new banner for a live event, shown only once an admin approves it (features/media).
    pendingBannerUrl: text(),
    gallery: jsonb().$type<string[]>().notNull().default([]),
    faqs: jsonb().$type<EventFaq[]>().notNull().default([]),
    currency: char({ length: 3 }).notNull().default("NGN"),
    feeBearer: feeBearer().notNull().default("buyer"),
    refundPolicy: refundPolicy().notNull().default("no_refunds"),
    // Minimum age to attend ("18+ only"); null when there's no limit.
    minAge: integer(),
    isFeatured: boolean().notNull().default(false),
    // Why CronTicket rejected or suspended it, shown to the organizer. Cleared when it goes live.
    reviewNote: text(),
    // The highest sales milestone (10, 25, 50, 100…) the organizer has been told about.
    salesMilestone: integer().notNull().default(0),
    publishedAt: timestamp({ withTimezone: true }),
    search: tsvector().generatedAlwaysAs(
      sql`setweight(to_tsvector('english', coalesce(title, '')), 'A') || setweight(to_tsvector('english', coalesce(summary, '')), 'B') || setweight(to_tsvector('english', coalesce(venue_name, '') || ' ' || coalesce(city, '')), 'C')`,
    ),
    ...timestamps,
  },
  (t) => [
    check("events_ends_after_start", sql`${t.endsAt} > ${t.startsAt}`),
    check("events_min_age_range", sql`${t.minAge} IS NULL OR ${t.minAge} BETWEEN 1 AND 99`),
    check(
      "events_location_present",
      sql`${t.format} = 'online' OR (${t.venueName} IS NOT NULL AND ${t.city} IS NOT NULL)`,
    ),
    index("events_status_starts_at_idx").on(t.status, t.startsAt),
    index("events_city_starts_at_idx").on(t.city, t.startsAt),
    index("events_category_starts_at_idx").on(t.categoryId, t.startsAt),
    index("events_organizer_id_idx").on(t.organizerId),
    index("events_series_id_idx").on(t.seriesId),
    index("events_search_idx").using("gin", t.search),
    index("events_title_trgm_idx").using("gin", sql`${t.title} gin_trgm_ops`),
  ],
);

export const tierVisibility = pgEnum("tier_visibility", ["public", "hidden", "presale"]);

export const ticketTiers = pgTable(
  "ticket_tiers",
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    name: text().notNull(),
    description: text(),
    // Price, quantity and sold count are per unit; a "Table for 10" unit issues 10 tickets.
    priceMinor: money().notNull(),
    quantity: integer().notNull(),
    soldCount: integer().notNull().default(0),
    ticketsPerUnit: integer().notNull().default(1),
    minPerOrder: integer().notNull().default(1),
    maxPerOrder: integer().notNull().default(10),
    salesStartAt: timestamp({ withTimezone: true }),
    salesEndAt: timestamp({ withTimezone: true }),
    visibility: tierVisibility().notNull().default("public"),
    presalePasswordHash: text(),
    isTransferable: boolean().notNull().default(true),
    sortOrder: integer().notNull().default(0),
    ...timestamps,
  },
  (t) => [
    check("ticket_tiers_sold_within_quantity", sql`${t.soldCount} >= 0 AND ${t.soldCount} <= ${t.quantity}`),
    check("ticket_tiers_price_non_negative", sql`${t.priceMinor} >= 0`),
    check("ticket_tiers_tickets_per_unit_range", sql`${t.ticketsPerUnit} BETWEEN 1 AND 50`),
    check("ticket_tiers_order_limits", sql`${t.minPerOrder} >= 1 AND ${t.minPerOrder} <= ${t.maxPerOrder}`),
    check(
      "ticket_tiers_presale_has_password",
      sql`${t.visibility} <> 'presale' OR ${t.presalePasswordHash} IS NOT NULL`,
    ),
    index("ticket_tiers_event_id_idx").on(t.eventId),
  ],
);

export const promoType = pgEnum("promo_type", ["percent", "fixed"]);

export const promoCodes = pgTable(
  "promo_codes",
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    code: text().notNull(),
    type: promoType().notNull(),
    // Percent (1–100) or a fixed amount in kobo, depending on `type`.
    value: integer().notNull(),
    // Null means the code applies to every tier of the event.
    tierIds: uuid().array(),
    minQuantity: integer().notNull().default(1),
    maxUses: integer(),
    usedCount: integer().notNull().default(0),
    startsAt: timestamp({ withTimezone: true }),
    endsAt: timestamp({ withTimezone: true }),
    isActive: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [
    unique("promo_codes_event_code_unique").on(t.eventId, t.code),
    check("promo_codes_code_uppercase", sql`${t.code} = upper(${t.code})`),
    check("promo_codes_value_positive", sql`${t.value} > 0`),
    check("promo_codes_percent_max", sql`${t.type} <> 'percent' OR ${t.value} <= 100`),
    check("promo_codes_uses_within_max", sql`${t.maxUses} IS NULL OR ${t.usedCount} <= ${t.maxUses}`),
  ],
);

export const staffRole = pgEnum("staff_role", ["scanner"]);

export const eventStaff = pgTable(
  "event_staff",
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: staffRole().notNull().default("scanner"),
    invitedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("event_staff_event_user_unique").on(t.eventId, t.userId),
    index("event_staff_user_id_idx").on(t.userId),
  ],
);

// An emailed invitation to scan tickets for an event. Accepting it adds an event_staff row and
// deletes the invite; only the token's SHA-256 is stored, so the link works only from the email.
export const eventStaffInvites = pgTable(
  "event_staff_invites",
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    email: text().notNull(),
    tokenHash: text().notNull().unique(),
    invitedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique("event_staff_invites_event_email_unique").on(t.eventId, t.email)],
);

// Page views are counted in Redis and flushed here nightly.
export const eventDailyStats = pgTable(
  "event_daily_stats",
  {
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    day: date().notNull(),
    views: integer().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.day] })],
);
