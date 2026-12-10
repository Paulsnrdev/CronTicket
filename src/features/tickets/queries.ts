import { and, asc, desc, eq, gte, lt } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";

const { events, orderItems, orders, tickets } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const ticketColumns = {
  id: tickets.id,
  code: tickets.code,
  status: tickets.status,
  tokenVersion: tickets.tokenVersion,
  holderName: tickets.holderName,
  checkedInAt: tickets.checkedInAt,
  tierName: orderItems.tierName,
  orderReference: orders.reference,
  refundPolicy: orders.refundPolicy,
};

const eventColumns = {
  id: events.id,
  slug: events.slug,
  title: events.title,
  startsAt: events.startsAt,
  endsAt: events.endsAt,
  timezone: events.timezone,
  format: events.format,
  venueName: events.venueName,
  address: events.address,
  city: events.city,
  onlineUrl: events.onlineUrl,
  minAge: events.minAge,
  bannerUrl: events.bannerUrl,
};

const owned = (db: Db) =>
  db
    .select({ ...ticketColumns, event: eventColumns })
    .from(tickets)
    .innerJoin(events, eq(events.id, tickets.eventId))
    .innerJoin(orderItems, eq(orderItems.id, tickets.orderItemId))
    .innerJoin(orders, eq(orders.id, orderItems.orderId));

export type MyTicket = NonNullable<Awaited<ReturnType<typeof getMyTicket>>>;

// The signed-in user's tickets, grouped by event: upcoming soonest first, past most recent first.
// An event counts as upcoming until it ends.
export async function listMyTickets(db: Db, userId: string, view: "upcoming" | "past", now: Date) {
  const rows = await owned(db)
    .where(and(eq(tickets.ownerUserId, userId), view === "upcoming" ? gte(events.endsAt, now) : lt(events.endsAt, now)))
    .orderBy(view === "upcoming" ? asc(events.startsAt) : desc(events.startsAt), asc(orderItems.tierName), asc(tickets.seq));

  const byEvent = new Map<string, { event: (typeof rows)[number]["event"]; tickets: Omit<(typeof rows)[number], "event">[] }>();
  for (const { event, ...ticket } of rows) {
    const group = byEvent.get(event.id) ?? { event, tickets: [] };
    group.tickets.push(ticket);
    byEvent.set(event.id, group);
  }
  return [...byEvent.values()];
}

// One ticket, only if the user owns it; anyone else gets null, the same as a missing ticket.
export async function getMyTicket(db: Db, userId: string, ticketId: string) {
  const [ticket] = await owned(db).where(and(eq(tickets.id, ticketId), eq(tickets.ownerUserId, userId)));
  return ticket ?? null;
}
