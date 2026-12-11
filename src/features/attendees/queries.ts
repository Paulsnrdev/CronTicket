import { and, asc, count, desc, eq, ilike, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";

import type { AttendeeFilters } from "./schemas";

const { events, orderItems, orders, ticketTiers, tickets } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export const ATTENDEES_PER_PAGE = 50;

// Escapes LIKE wildcards so a search for "50%" finds that text.
const like = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

// Every filter, always with the organizer's own event in the WHERE.
function attendeeWhere(organizerId: string, eventId: string, filters: Omit<AttendeeFilters, "page">): SQL | undefined {
  const conditions: (SQL | undefined)[] = [eq(tickets.eventId, eventId), eq(events.organizerId, organizerId)];
  if (filters.tier) conditions.push(eq(tickets.tierId, filters.tier));
  if (filters.show === "void") conditions.push(inArray(tickets.status, ["cancelled", "refunded"]));
  else conditions.push(eq(tickets.status, "valid"));
  if (filters.show === "checked_in") conditions.push(isNotNull(tickets.checkedInAt));
  if (filters.show === "waiting") conditions.push(isNull(tickets.checkedInAt));
  if (filters.kind !== "all") conditions.push(eq(orders.isComplimentary, filters.kind === "complimentary"));
  if (filters.q) {
    const pattern = like(filters.q);
    conditions.push(
      or(
        ilike(tickets.holderName, pattern),
        ilike(tickets.holderEmail, pattern),
        ilike(tickets.code, pattern),
        ilike(orders.reference, pattern),
        ilike(orders.buyerName, pattern),
        ilike(orders.buyerEmail, pattern),
      ),
    );
  }
  return and(...conditions);
}

const attendeeColumns = {
  id: tickets.id,
  code: tickets.code,
  holderName: tickets.holderName,
  holderEmail: tickets.holderEmail,
  status: tickets.status,
  checkedInAt: tickets.checkedInAt,
  tierName: ticketTiers.name,
  reference: orders.reference,
  buyerName: orders.buyerName,
  buyerEmail: orders.buyerEmail,
  buyerPhone: orders.buyerPhone,
  isComplimentary: orders.isComplimentary,
  orderedAt: orders.createdAt,
};

function attendeeQuery(db: Db, organizerId: string, eventId: string, filters: Omit<AttendeeFilters, "page">) {
  return db
    .select(attendeeColumns)
    .from(tickets)
    .innerJoin(events, eq(events.id, tickets.eventId))
    .innerJoin(ticketTiers, eq(ticketTiers.id, tickets.tierId))
    .innerJoin(orderItems, eq(orderItems.id, tickets.orderItemId))
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(attendeeWhere(organizerId, eventId, filters))
    .$dynamic();
}

// One page of an event's attendees, newest orders first, with the total for paging.
export async function listAttendees(db: Db, organizerId: string, eventId: string, filters: AttendeeFilters) {
  const [rows, [total]] = await Promise.all([
    attendeeQuery(db, organizerId, eventId, filters)
      .orderBy(desc(orders.createdAt), asc(tickets.seq))
      .limit(ATTENDEES_PER_PAGE)
      .offset((filters.page - 1) * ATTENDEES_PER_PAGE),
    db
      .select({ value: count() })
      .from(tickets)
      .innerJoin(events, eq(events.id, tickets.eventId))
      .innerJoin(orderItems, eq(orderItems.id, tickets.orderItemId))
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(attendeeWhere(organizerId, eventId, filters)),
  ]);
  return { rows, total: total.value };
}

// Every matching attendee, for the CSV export.
export async function attendeesForExport(db: Db, organizerId: string, eventId: string, filters: Omit<AttendeeFilters, "page">) {
  return attendeeQuery(db, organizerId, eventId, filters).orderBy(asc(ticketTiers.sortOrder), asc(tickets.holderName));
}

// Valid tickets and check-ins per ticket type, for the top of the page.
export async function attendeeSummary(db: Db, organizerId: string, eventId: string) {
  return db
    .select({
      tierId: ticketTiers.id,
      name: ticketTiers.name,
      tickets: sql<number>`count(${tickets.id}) filter (where ${tickets.status} = 'valid')::int`,
      checkedIn: sql<number>`count(${tickets.id}) filter (where ${tickets.status} = 'valid' and ${tickets.checkedInAt} is not null)::int`,
      complimentary: sql<number>`count(${tickets.id}) filter (where ${tickets.status} = 'valid' and ${orders.isComplimentary})::int`,
    })
    .from(ticketTiers)
    .innerJoin(events, eq(events.id, ticketTiers.eventId))
    .leftJoin(tickets, eq(tickets.tierId, ticketTiers.id))
    .leftJoin(orderItems, eq(orderItems.id, tickets.orderItemId))
    .leftJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(eq(ticketTiers.eventId, eventId), eq(events.organizerId, organizerId)))
    .groupBy(ticketTiers.id)
    .orderBy(asc(ticketTiers.sortOrder), asc(ticketTiers.priceMinor));
}
