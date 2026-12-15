import { and, asc, eq, gt, isNull, lt } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { REFUND_POLICIES } from "@/features/checkout/refund-policy";
import { notify } from "@/features/notifications/service";
import { formatEventRange } from "@/lib/dates";
import { orderConfirmationMessage, type EmailMessage } from "@/lib/email/templates";
import { logger } from "@/lib/logger";
import { formatMoney } from "@/lib/money";
import { signTicketToken } from "@/lib/ticket-token";

import { orderLink } from "./access";
import { announceSalesMilestone } from "./milestones";
import { getOrderWithTickets } from "./queries";
import type { TicketsDocument } from "./ticket-pdf";

const { orders } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export type ConfirmationDeps = {
  send: (message: EmailMessage) => Promise<void>;
  renderPdf: (order: TicketsDocument, tokenFor: (ticket: TicketsDocument["tickets"][number]) => string) => Promise<Buffer>;
  appUrl: string;
  // Derives the order link's key (BETTER_AUTH_SECRET).
  orderSecret: string;
  ticketSecret: string;
};

// Emails the buyer their tickets, once. Fulfilment may announce a paid order several times (webhook,
// result page, retries), so the order is claimed first; if sending fails the claim is released and
// the next announcement tries again. Never throws: a payment is complete whether or not this works.
// A buyer who was signed in also gets an in-app notification, once the email has gone.
export async function sendOrderConfirmation(db: Db, deps: ConfirmationDeps, orderId: string, now: Date): Promise<void> {
  const [claimed] = await db
    .update(orders)
    .set({ confirmationSentAt: now })
    .where(and(eq(orders.id, orderId), eq(orders.status, "paid"), isNull(orders.confirmationSentAt)))
    .returning({ id: orders.id });
  if (!claimed) return;

  try {
    const order = await getOrderWithTickets(db, orderId);
    if (!order) return;
    const { event } = order;

    const counts = new Map<string, number>();
    for (const ticket of order.tickets) counts.set(ticket.tierName, (counts.get(ticket.tierName) ?? 0) + 1);
    const pdf = await deps.renderPdf(order, (ticket) => signTicketToken(ticket.id, ticket.tokenVersion, deps.ticketSecret));
    const policy = REFUND_POLICIES[order.refundPolicy];

    await deps.send(
      orderConfirmationMessage({
        to: order.buyerEmail,
        buyerName: order.buyerName,
        eventTitle: event.title,
        when: formatEventRange(event.startsAt, event.endsAt, event.timezone),
        where: event.format === "online" ? "Online event" : [event.venueName, event.address, event.city].filter(Boolean).join(", "),
        ticketLines: [...counts].map(([tier, count]) => `${count} × ${tier}`),
        reference: order.reference,
        total: order.isComplimentary
          ? "Complimentary, from the organizer"
          : order.totalMinor === 0
            ? "Free"
            : `${formatMoney(order.totalMinor, order.currency)} paid`,
        onlineUrl: event.format === "online" ? event.onlineUrl : null,
        minAge: event.minAge,
        refundPolicy: `${policy.title}. ${policy.detail}`,
        orderUrl: orderLink(deps.appUrl, order.reference, deps.orderSecret),
        pdf: { filename: `CronTicket-${order.reference}.pdf`, content: pdf },
      }),
    );
    if (order.userId) {
      const count = order.tickets.length;
      await notify(db, order.userId, {
        type: "order_paid",
        title: `Your tickets for ${event.title} are ready`,
        body: `${count} ${count === 1 ? "ticket" : "tickets"} · order ${order.reference}. We've also emailed them to you.`,
        link: "/account/tickets",
      });
    }
    if (!order.isComplimentary) await announceSalesMilestone(db, orderId);
  } catch (error) {
    logger.error("Order confirmation not sent; will retry when the order is next confirmed", { orderId, error: String(error) });
    await db
      .update(orders)
      .set({ confirmationSentAt: null })
      .where(eq(orders.id, orderId))
      .catch((releaseError: unknown) => logger.error("Couldn't release a confirmation claim", { orderId, error: String(releaseError) }));
  }
}

// How far back the nightly retry looks, and how long it leaves a fresh order to its first send.
const RETRY_WINDOW_MS = 7 * 24 * 60 * 60_000;
const FIRST_SEND_MS = 10 * 60_000;

// The nightly `resend-confirmations` cron: paid orders whose email failed (the claim was released)
// and that nothing has confirmed again since, such as one paid only by webhook. A week back at
// most, 50 a night, oldest first.
export async function resendUnsentConfirmations(db: Db, deps: ConfirmationDeps, now: Date): Promise<number> {
  const unsent = await db
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.status, "paid"),
        isNull(orders.confirmationSentAt),
        gt(orders.paidAt, new Date(now.getTime() - RETRY_WINDOW_MS)),
        lt(orders.paidAt, new Date(now.getTime() - FIRST_SEND_MS)),
      ),
    )
    .orderBy(asc(orders.paidAt))
    .limit(50);
  for (const order of unsent) await sendOrderConfirmation(db, deps, order.id, now);
  return unsent.length;
}
