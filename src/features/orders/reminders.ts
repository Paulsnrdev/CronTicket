import { and, eq, gt, isNull, lte } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { formatEventRange } from "@/lib/dates";
import { eventReminderMessage, type EmailMessage } from "@/lib/email/templates";
import { logger } from "@/lib/logger";

import { orderLink } from "./access";

const { events, orders, users } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export type ReminderDeps = { send: (message: EmailMessage) => Promise<void>; appUrl: string; orderSecret: string };

const HOUR = 60 * 60_000;

// The daily `event-reminders` cron. Each run takes the events starting 12 to 36 hours from now,
// so consecutive days cover every start time exactly once and the email lands the day before.
// One email per paid order, to the buyer; account holders who turned reminders off are skipped.
// Each order is claimed first, so overlapping runs can't send twice; a failed send releases the
// claim for the next run, while the event is still in its window.
export async function sendEventReminders(db: Db, deps: ReminderDeps, now: Date): Promise<number> {
  const due = await db
    .select({
      id: orders.id,
      reference: orders.reference,
      buyerName: orders.buyerName,
      buyerEmail: orders.buyerEmail,
      prefs: users.notificationPrefs,
      event: {
        title: events.title,
        startsAt: events.startsAt,
        endsAt: events.endsAt,
        timezone: events.timezone,
        format: events.format,
        venueName: events.venueName,
        address: events.address,
        city: events.city,
        onlineUrl: events.onlineUrl,
      },
    })
    .from(orders)
    .innerJoin(events, eq(events.id, orders.eventId))
    .leftJoin(users, eq(users.id, orders.userId))
    .where(
      and(
        eq(orders.status, "paid"),
        isNull(orders.reminderSentAt),
        eq(events.status, "published"),
        gt(events.startsAt, new Date(now.getTime() + 12 * HOUR)),
        lte(events.startsAt, new Date(now.getTime() + 36 * HOUR)),
      ),
    );

  let sent = 0;
  for (const order of due) {
    if (order.prefs && !order.prefs.email.reminders) continue;
    const [claimed] = await db
      .update(orders)
      .set({ reminderSentAt: now })
      .where(and(eq(orders.id, order.id), isNull(orders.reminderSentAt)))
      .returning({ id: orders.id });
    if (!claimed) continue;

    const { event } = order;
    try {
      await deps.send(
        eventReminderMessage({
          to: order.buyerEmail,
          buyerName: order.buyerName,
          eventTitle: event.title,
          when: formatEventRange(event.startsAt, event.endsAt, event.timezone),
          where: event.format === "online" ? "Online event" : [event.venueName, event.address, event.city].filter(Boolean).join(", "),
          onlineUrl: event.format === "online" ? event.onlineUrl : null,
          orderUrl: orderLink(deps.appUrl, order.reference, deps.orderSecret),
          hasAccount: order.prefs !== null,
        }),
      );
      sent += 1;
    } catch (error) {
      logger.error("Event reminder not sent; the next run retries", { orderId: order.id, error: String(error) });
      await db.update(orders).set({ reminderSentAt: null }).where(eq(orders.id, order.id));
    }
  }
  return sent;
}
