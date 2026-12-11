import { and, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { hashAccessKey, orderAccessKey } from "@/features/orders/access";
import { issueFreeOrder } from "@/features/payments/fulfilment";
import { heldUnits, type StockDeps } from "@/features/ticket-tiers/service";
import { randomCode } from "@/lib/codes";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";

import type { Complimentary } from "./schemas";

const { auditLogs, bookingReservations, events, orderItems, orders, ticketTiers, users } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export type ComplimentaryDeps = StockDeps & {
  // Derives the order link's key (BETTER_AUTH_SECRET), as checkout does.
  orderSecret: string;
};

const SOLD_OUT = "There aren't enough of these left. Add more to the ticket type first.";

// Gives someone free tickets from one of the event's ticket types, as a ₦0 order in their name:
// no payment, no fees and nothing owed to the organizer. They come out of the type's stock like a
// sale (the Redis counter first, then Postgres as the final guard), so a comp can't oversell the
// event. The caller sends the confirmation email.
export async function issueComplimentaryTickets(
  db: Db,
  deps: ComplimentaryDeps,
  actorId: string,
  organizerId: string,
  eventId: string,
  input: Complimentary,
  now: Date,
): Promise<{ orderId: string; reference: string }> {
  const [event] = await db
    .select({ id: events.id, status: events.status, endsAt: events.endsAt, currency: events.currency, feeBearer: events.feeBearer, refundPolicy: events.refundPolicy })
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.organizerId, organizerId)));
  if (!event) throw new AppError("NOT_FOUND", "Event not found.");
  if (event.status !== "published") throw new AppError("CONFLICT", "Complimentary tickets can be sent once the event is live.");
  if (event.endsAt <= now) throw new AppError("CONFLICT", "This event has ended.");

  const [tier] = await db
    .select({ id: ticketTiers.id, name: ticketTiers.name, ticketsPerUnit: ticketTiers.ticketsPerUnit })
    .from(ticketTiers)
    .where(and(eq(ticketTiers.id, input.tierId), eq(ticketTiers.eventId, event.id)));
  if (!tier) throw new AppError("VALIDATION_ERROR", "Choose a ticket type.", { tierId: ["Choose a ticket type from this event."] });

  const stock = await deps.adjust(event.id, tier.id, -input.quantity);
  if (stock === "short") throw new AppError("CONFLICT", SOLD_OUT, { quantity: [SOLD_OUT] });
  const moved = stock === "ok";

  try {
    return await db.transaction(async (tx) => {
      // No Redis counter: carts are only in Postgres, so leave their tickets alone.
      if (!moved) {
        const [row] = await tx.select({ quantity: ticketTiers.quantity, soldCount: ticketTiers.soldCount }).from(ticketTiers).where(eq(ticketTiers.id, tier.id)).for("update");
        if (row.soldCount + (await heldUnits(tx, event.id, tier.id)) + input.quantity > row.quantity) {
          throw new AppError("CONFLICT", SOLD_OUT, { quantity: [SOLD_OUT] });
        }
      }
      // Their account, if they have one with this email confirmed; otherwise the tickets join it
      // when they sign up and verify (tickets/claim.ts).
      const [account] = await tx.select({ id: users.id }).from(users).where(and(eq(users.email, input.email), eq(users.emailVerified, true)));
      const items = [{ tierId: tier.id, quantity: input.quantity }];
      // Orders need a reservation; this one is already used up.
      const [reservation] = await tx
        .insert(bookingReservations)
        .values({ eventId: event.id, userId: account?.id ?? null, items, expiresAt: now, status: "active" })
        .returning({ id: bookingReservations.id });

      const reference = `CT-${randomCode(8)}`;
      const [order] = await tx
        .insert(orders)
        .values({
          reference,
          eventId: event.id,
          userId: account?.id ?? null,
          reservationId: reservation.id,
          buyerName: input.name,
          buyerEmail: input.email,
          buyerPhone: "",
          currency: event.currency,
          subtotalMinor: 0,
          totalMinor: 0,
          commissionRateBps: 0,
          feeBearer: event.feeBearer,
          refundPolicy: event.refundPolicy,
          isComplimentary: true,
          accessKeyHash: hashAccessKey(orderAccessKey(reference, deps.orderSecret)),
        })
        .returning({ id: orders.id, reference: orders.reference });
      await tx.insert(orderItems).values({
        orderId: order.id,
        tierId: tier.id,
        tierName: tier.name,
        unitPriceMinor: 0,
        ticketsPerUnit: tier.ticketsPerUnit,
        quantity: input.quantity,
      });

      if (!(await issueFreeOrder(tx, order.id, now))) throw new AppError("CONFLICT", SOLD_OUT, { quantity: [SOLD_OUT] });
      await tx.insert(auditLogs).values({
        actorId,
        action: "tickets.complimentary_issued",
        targetType: "order",
        targetId: order.id,
        metadata: { eventId: event.id, tierId: tier.id, quantity: input.quantity },
      });
      return { orderId: order.id, reference: order.reference };
    });
  } catch (error) {
    // The counter moved but no tickets were issued: put the stock back.
    if (moved) {
      await deps.adjust(event.id, tier.id, input.quantity).catch((undo: unknown) =>
        logger.error("Couldn't return complimentary stock; the counter needs rebuilding", { tierId: tier.id, error: String(undo) }),
      );
    }
    throw error;
  }
}
