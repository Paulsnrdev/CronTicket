import { createHash, createHmac } from "node:crypto";

import { and, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { reservationLines, type ReservationLine } from "@/features/reservations/queries";
import { HOLD_GRACE_MS } from "@/features/reservations/service";
import { randomCode } from "@/lib/codes";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { issueFreeOrder, type FulfilmentDeps } from "@/features/payments/fulfilment";
import type { HoldItem } from "@/features/reservations/inventory";
import type { Paystack } from "@/lib/paystack";

import { applyPromo, priceOrder, type FeeBearer, type OrderPrice } from "./pricing";
import type { CheckoutInput } from "./schemas";
import { getFeeSettings } from "./settings";

const { bookingReservations, events, orderItems, orders, payments, promoCodes } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export type Quote = {
  price: OrderPrice;
  commissionBps: number;
  promoCodeId: string | null;
  promoError: string | null;
};

// Prices a reservation, with an optional promo code, entirely from rows read here.
export async function quoteCheckout(
  db: Db,
  reservation: { eventId: string; feeBearer: FeeBearer; lines: ReservationLine[] },
  promoCode: string | undefined,
  now: Date,
): Promise<Quote> {
  const fees = await getFeeSettings(db);
  let discountMinor = 0;
  let promoCodeId: string | null = null;
  let promoError: string | null = null;

  if (promoCode) {
    const [promo] = await db
      .select()
      .from(promoCodes)
      .where(and(eq(promoCodes.eventId, reservation.eventId), eq(promoCodes.code, promoCode)));
    const result = promo ? applyPromo(promo, reservation.lines, now) : null;
    if (!promo || !result) promoError = "That promo code isn't valid for this event.";
    else if (!result.ok) promoError = result.message;
    else {
      discountMinor = result.discountMinor;
      promoCodeId = promo.id;
    }
  }

  const price = priceOrder({ lines: reservation.lines, discountMinor, feeBearer: reservation.feeBearer, ...fees });
  return { price, commissionBps: fees.commissionBps, promoCodeId, promoError };
}

// The secret half of a guest's order link. Derived rather than stored, so the confirmation email
// can rebuild it at any time; only its hash is kept on the order.
export function orderAccessKey(reference: string, secret: string): string {
  return createHmac("sha256", secret).update(`order-access:${reference}`).digest("base64url");
}

const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

type Deps = { paystack: Paystack; convertHold: FulfilmentDeps["convertHold"]; secret: string; appUrl: string };

type Prepared =
  | { kind: "free"; orderReference: string; eventId: string; holdId: string; items: HoldItem[] }
  | { kind: "paid"; orderReference: string; paymentReference: string; totalMinor: number; currency: string };

// Turns a hold into a pending order and a Paystack payment, and returns where to send the buyer:
// Paystack's payment page, or for a free order (no payment) straight to the result page.
// Starting again on the same hold (back from Paystack, a double click, a typo fixed) reuses the
// order and opens a new payment attempt: earlier attempts stay pending in case one was paid.
export async function startCheckout(
  db: Db,
  deps: Deps,
  input: CheckoutInput & { userId: string | null },
  now: Date,
): Promise<{ redirectUrl: string }> {
  const prepared = await db.transaction(async (tx): Promise<Prepared> => {
    // Locks the hold, so two submits for it run one after the other.
    const [reservation] = await tx
      .select()
      .from(bookingReservations)
      .where(eq(bookingReservations.id, input.reservationId))
      .for("update");
    if (!reservation || reservation.status !== "active" || reservation.expiresAt.getTime() - HOLD_GRACE_MS <= now.getTime()) {
      throw new AppError("CONFLICT", "Your ticket hold has ended. Choose your tickets again.");
    }

    const [event] = await tx
      .select({ currency: events.currency, feeBearer: events.feeBearer, refundPolicy: events.refundPolicy })
      .from(events)
      .where(eq(events.id, reservation.eventId));
    const lines = await reservationLines(tx, reservation.items);
    const quote = await quoteCheckout(tx, { eventId: reservation.eventId, feeBearer: event.feeBearer, lines }, input.promoCode, now);
    if (quote.promoError) throw new AppError("VALIDATION_ERROR", quote.promoError, { promoCode: [quote.promoError] });

    const [existing] = await tx.select().from(orders).where(eq(orders.reservationId, reservation.id));
    if (existing && existing.status !== "pending") {
      throw new AppError("CONFLICT", "This order has already been completed.");
    }

    // A promo use is claimed with the order and given back if the order changes code.
    if (quote.promoCodeId && quote.promoCodeId !== existing?.promoCodeId) {
      const claimed = await tx
        .update(promoCodes)
        .set({ usedCount: sql`${promoCodes.usedCount} + 1` })
        .where(and(eq(promoCodes.id, quote.promoCodeId), or(isNull(promoCodes.maxUses), lt(promoCodes.usedCount, promoCodes.maxUses))))
        .returning({ id: promoCodes.id });
      if (claimed.length === 0) {
        throw new AppError("VALIDATION_ERROR", "This promo code has been fully used.", { promoCode: ["Fully used."] });
      }
    }
    if (existing?.promoCodeId && existing.promoCodeId !== quote.promoCodeId) {
      await tx
        .update(promoCodes)
        .set({ usedCount: sql`${promoCodes.usedCount} - 1` })
        .where(and(eq(promoCodes.id, existing.promoCodeId), gt(promoCodes.usedCount, 0)));
    }

    const { price } = quote;
    const details = {
      userId: existing?.userId ?? input.userId,
      buyerName: input.buyerName,
      buyerEmail: input.buyerEmail,
      buyerPhone: input.buyerPhone,
      subtotalMinor: price.subtotalMinor,
      discountMinor: price.discountMinor,
      buyerFeeMinor: price.buyerFeeMinor,
      totalMinor: price.totalMinor,
      commissionMinor: price.commissionMinor,
      feeBearer: event.feeBearer,
      // The policy shown when the buyer paid is the one that applies to these tickets.
      refundPolicy: event.refundPolicy,
      promoCodeId: quote.promoCodeId,
    };

    let order: { id: string; reference: string };
    if (existing) {
      await tx.update(orders).set(details).where(eq(orders.id, existing.id));
      await tx.delete(orderItems).where(eq(orderItems.orderId, existing.id));
      order = existing;
    } else {
      const reference = `CT-${randomCode(8)}`;
      [order] = await tx
        .insert(orders)
        .values({
          ...details,
          reference,
          eventId: reservation.eventId,
          reservationId: reservation.id,
          currency: event.currency,
          commissionRateBps: quote.commissionBps,
          accessKeyHash: hashKey(orderAccessKey(reference, deps.secret)),
        })
        .returning({ id: orders.id, reference: orders.reference });
    }

    await tx.insert(orderItems).values(
      lines.map((line) => ({
        orderId: order.id,
        tierId: line.tierId,
        tierName: line.name,
        unitPriceMinor: line.unitPriceMinor,
        ticketsPerUnit: line.ticketsPerUnit,
        quantity: line.quantity,
      })),
    );

    if (price.totalMinor === 0) {
      const items = await issueFreeOrder(tx, order.id, now);
      if (!items) throw new AppError("CONFLICT", "These tickets have just sold out.");
      return { kind: "free", orderReference: order.reference, eventId: reservation.eventId, holdId: reservation.id, items };
    }

    const [payment] = await tx
      .insert(payments)
      .values({
        orderId: order.id,
        reference: `${order.reference}-${randomCode(4)}`,
        amountMinor: price.totalMinor,
        currency: event.currency,
      })
      .returning({ reference: payments.reference });
    return {
      kind: "paid",
      orderReference: order.reference,
      paymentReference: payment.reference,
      totalMinor: price.totalMinor,
      currency: event.currency,
    };
  });

  const resultUrl = new URL("/checkout/result", deps.appUrl);
  if (prepared.kind === "free") {
    await deps.convertHold(prepared.eventId, prepared.holdId, prepared.items).catch((error: unknown) =>
      logger.error("Couldn't convert a free order's hold in Redis", { order: prepared.orderReference, error: String(error) }),
    );
    resultUrl.searchParams.set("order", prepared.orderReference);
    return { redirectUrl: resultUrl.toString() };
  }

  // No query string: Paystack appends `?trxref=…&reference=…` itself, and a reference of our own
  // would arrive twice.
  try {
    const { authorizationUrl } = await deps.paystack.initialize({
      email: input.buyerEmail,
      amountMinor: prepared.totalMinor,
      currency: prepared.currency,
      reference: prepared.paymentReference,
      callbackUrl: resultUrl.toString(),
      metadata: { orderReference: prepared.orderReference },
    });
    return { redirectUrl: authorizationUrl };
  } catch (error) {
    // Paystack never saw this attempt, so it can't be paid; the buyer can simply try again.
    await db
      .update(payments)
      .set({ status: "failed" })
      .where(and(eq(payments.reference, prepared.paymentReference), eq(payments.status, "pending")));
    throw error;
  }
}
