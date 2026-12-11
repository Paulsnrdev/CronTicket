import { and, count, eq, lt } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { notify } from "@/features/notifications/service";
import { logger } from "@/lib/logger";

const { events, orderItems, orders, organizerProfiles, tickets } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// 10, 25, 50, 100, 250, 500, 1,000, 2,500… : the highest one reached, or 0 below 10.
export function salesMilestone(sold: number): number {
  let reached = 0;
  for (let base = 10; base <= sold; base *= 10) {
    for (const step of [1, 2.5, 5]) if (base * step <= sold) reached = base * step;
  }
  return reached;
}

// Tells the organizer when an order takes the event past a sales milestone. The event row records
// the last one announced and is only ever raised, so each milestone goes out once, however many
// orders finish at the same moment, and refunds that dip below it never repeat it.
// Never throws: it runs inside the buyer's confirmation, which must not be undone by it.
export async function announceSalesMilestone(db: Db, orderId: string): Promise<void> {
  try {
    await announce(db, orderId);
  } catch (error) {
    logger.error("Sales milestone not checked", { orderId, error: String(error) });
  }
}

async function announce(db: Db, orderId: string) {
  const [order] = await db.select({ eventId: orders.eventId }).from(orders).where(eq(orders.id, orderId));
  if (!order) return;

  // Tickets people paid for or registered for; the organizer's complimentary ones don't count.
  const [{ sold }] = await db
    .select({ sold: count() })
    .from(tickets)
    .innerJoin(orderItems, eq(orderItems.id, tickets.orderItemId))
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(eq(tickets.eventId, order.eventId), eq(tickets.status, "valid"), eq(orders.isComplimentary, false)));
  const milestone = salesMilestone(sold);
  if (milestone === 0) return;

  const [event] = await db
    .update(events)
    .set({ salesMilestone: milestone })
    .where(and(eq(events.id, order.eventId), lt(events.salesMilestone, milestone)))
    .returning({ id: events.id, title: events.title, organizerId: events.organizerId });
  if (!event) return;

  const [owner] = await db.select({ userId: organizerProfiles.userId }).from(organizerProfiles).where(eq(organizerProfiles.id, event.organizerId));
  if (!owner) return;
  await notify(db, owner.userId, {
    type: "sales_milestone",
    title: `${milestone.toLocaleString("en-NG")} tickets sold for ${event.title}`,
    body: "You've reached a new milestone. See who's coming.",
    link: `/organizer/events/${event.id}/attendees`,
  });
}
