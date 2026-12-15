import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import {
  bookingReservations,
  events,
  ledgerEntries,
  orderItems,
  orders,
  payments,
  platformSettings,
  promoCodes,
  refunds,
  ticketTiers,
  tickets,
} from "@/db/schema";
import { startCheckout } from "@/features/checkout/service";
import { DEFAULT_PAYSTACK_FEE, paystackFee } from "@/features/checkout/pricing";
import { expireReservation } from "@/features/payments/expiry";
import { fulfilPayment } from "@/features/payments/fulfilment";
import { handlePaystackEvent } from "@/features/payments/webhook";
import { HOLD_MS } from "@/features/reservations/service";

import { createEvent, createTier } from "../helpers/factories";
import { fakePaystack, fakeTransfers } from "../helpers/fake-paystack";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
const now = new Date();
const afterHold = new Date(now.getTime() + HOLD_MS + 1);

beforeAll(async () => {
  ({ db } = await createTestDb());
  await db.insert(platformSettings).values([
    { key: "commission_rate_bps", value: 500 },
    { key: "commission_flat_minor", value: 10_000 },
    { key: "paystack_fee", value: DEFAULT_PAYSTACK_FEE },
  ]);
});

// Fakes for Paystack and Redis, recording what fulfilment asked of them.
function services() {
  const paystack = fakePaystack();
  const converted: string[] = [];
  const released: string[] = [];
  const paid: string[] = [];
  return {
    paystack,
    converted,
    released,
    paid,
    deps: {
      paystack,
      convertHold: async (_eventId: string, holdId: string) => void converted.push(holdId),
      releaseHold: async (_eventId: string, holdId: string) => void released.push(holdId),
      orderPaid: (orderId: string) => void paid.push(orderId),
      payouts: { transfers: fakeTransfers(), send: async () => {}, appUrl: "https://cronticket.test" },
    },
  };
}

// An event with one tier, a hold of `quantity` units and a checkout started on it: the state a
// buyer is in while on Paystack's page.
async function checkedOut(
  s: ReturnType<typeof services>,
  options: {
    quantity?: number;
    stock?: number;
    priceMinor?: number;
    ticketsPerUnit?: number;
    promo?: boolean;
    feeBearer?: "buyer" | "organizer";
  } = {},
) {
  const { event } = await createEvent(db);
  if (options.feeBearer) await db.update(events).set({ feeBearer: options.feeBearer }).where(eq(events.id, event.id));
  const tier = await createTier(db, event.id, options.stock ?? 100);
  await db
    .update(ticketTiers)
    .set({ priceMinor: options.priceMinor ?? 1_000_000, ticketsPerUnit: options.ticketsPerUnit ?? 1 })
    .where(eq(ticketTiers.id, tier.id));
  if (options.promo) await db.insert(promoCodes).values({ eventId: event.id, code: "LAGOS10", type: "percent", value: 10 });
  const [reservation] = await db
    .insert(bookingReservations)
    .values({ eventId: event.id, items: [{ tierId: tier.id, quantity: options.quantity ?? 2 }], expiresAt: new Date(now.getTime() + HOLD_MS) })
    .returning();

  const { order, payment, redirectUrl } = await checkoutHold(s, reservation.id, options.promo ? "LAGOS10" : undefined);
  return { event, tier, reservation, order, payment, redirectUrl };
}

async function checkoutHold(s: ReturnType<typeof services>, reservationId: string, promoCode?: string) {
  const { redirectUrl } = await startCheckout(
    db,
    { ...s.deps, secret: "s".repeat(32), appUrl: "https://cronticket.test" },
    { reservationId, buyerName: "Tunde Bakare", buyerEmail: "tunde@example.com", buyerPhone: "+2348098765432", promoCode, userId: null },
    now,
  );
  const [order] = await db.select().from(orders).where(eq(orders.reservationId, reservationId));
  const [payment] = await db.select().from(payments).where(eq(payments.orderId, order.id));
  return { order, payment, redirectUrl };
}

const ticketsOf = (orderId: string) =>
  db.select({ code: tickets.code, seq: tickets.seq }).from(tickets).innerJoin(orderItems, eq(orderItems.id, tickets.orderItemId)).where(eq(orderItems.orderId, orderId));
const orderOf = async (id: string) => (await db.select().from(orders).where(eq(orders.id, id)))[0];
const tierOf = async (id: string) => (await db.select().from(ticketTiers).where(eq(ticketTiers.id, id)))[0];

describe("fulfilPayment", () => {
  it("issues the tickets once Paystack confirms the payment", async () => {
    const s = services();
    const { order, payment, tier, reservation, event } = await checkedOut(s, { quantity: 2, ticketsPerUnit: 10, priceMinor: 5_000_000, promo: true });
    s.paystack.pay(payment.reference, payment.amountMinor, 150_000);

    expect(await fulfilPayment(db, s.deps, payment.reference, now)).toBe("paid");

    const issued = await ticketsOf(order.id);
    const [settled] = await db.select().from(payments).where(eq(payments.id, payment.id));
    const ledger = await db.select().from(ledgerEntries).where(eq(ledgerEntries.orderId, order.id));
    const [held] = await db.select().from(bookingReservations).where(eq(bookingReservations.id, reservation.id));

    expect((await orderOf(order.id)).status).toBe("paid");
    expect(settled).toMatchObject({ status: "success", providerFeeMinor: 150_000, channel: "card", providerTransactionId: "4200001" });
    // Two "tables for 10": twenty separate tickets with unique codes.
    expect(issued).toHaveLength(20);
    expect(new Set(issued.map((t) => t.code)).size).toBe(20);
    expect((await tierOf(tier.id)).soldCount).toBe(2);
    // The organizer is owed the discounted ticket price, nothing of the fees.
    expect(ledger).toMatchObject([
      { type: "sale", bucket: "pending", amountMinor: order.subtotalMinor - order.discountMinor, organizerId: event.organizerId },
    ]);
    expect(held.status).toBe("converted");
    expect(s.converted).toEqual([reservation.id]);
    expect(s.paid).toEqual([order.id]);
  });

  it("credits the organizer less the commission when the event absorbs it", async () => {
    const s = services();
    const { order, payment } = await checkedOut(s, { quantity: 2, feeBearer: "organizer" });
    s.paystack.pay(payment.reference, payment.amountMinor);

    expect(await fulfilPayment(db, s.deps, payment.reference, now)).toBe("paid");

    // 2 × ₦10,000; commission 5% + ₦100 × 2 = ₦1,200, taken from the organizer, not the buyer.
    expect(order).toMatchObject({ feeBearer: "organizer", commissionMinor: 120_000 });
    expect(order.totalMinor - paystackFee(order.totalMinor, DEFAULT_PAYSTACK_FEE)).toBe(2_000_000);
    const ledger = await db.select().from(ledgerEntries).where(eq(ledgerEntries.orderId, order.id));
    expect(ledger).toMatchObject([{ type: "sale", amountMinor: 1_880_000 }]);
  });

  // Phase 4 exit criterion.
  it("issues one set of tickets however many times the payment is confirmed", async () => {
    const s = services();
    const { order, payment, tier } = await checkedOut(s, { quantity: 3 });
    s.paystack.pay(payment.reference, payment.amountMinor);
    const webhook = { event: "charge.success", data: { id: 4_200_001, reference: payment.reference, status: "success" } };

    const outcomes = await Promise.all([
      handlePaystackEvent(db, s.deps, webhook, now),
      handlePaystackEvent(db, s.deps, webhook, now),
      fulfilPayment(db, s.deps, payment.reference, now),
    ]);
    await handlePaystackEvent(db, s.deps, webhook, now);
    await fulfilPayment(db, s.deps, payment.reference, now);

    expect(outcomes[2]).toBe("paid");
    expect(await ticketsOf(order.id)).toHaveLength(3);
    expect(await db.select().from(ledgerEntries).where(eq(ledgerEntries.orderId, order.id))).toHaveLength(1);
    expect((await tierOf(tier.id)).soldCount).toBe(3);
    expect(await db.select().from(orders).where(eq(orders.reservationId, order.reservationId))).toHaveLength(1);
  });

  // Phase 10 load test. Redis normally stops more holds than there are tickets; this is the case
  // where it didn't, so only Postgres's conditional update stands between buyers and overselling.
  it("never sells more than the stock when many payments land at once", async () => {
    const s = services();
    const first = await checkedOut(s, { quantity: 1, stock: 10 });
    const others = await db
      .insert(bookingReservations)
      .values(Array.from({ length: 24 }, () => ({ eventId: first.event.id, items: [{ tierId: first.tier.id, quantity: 1 }], expiresAt: new Date(now.getTime() + HOLD_MS) })))
      .returning();
    const buyers = [first, ...(await Promise.all(others.map((r) => checkoutHold(s, r.id))))];
    for (const { payment } of buyers) s.paystack.pay(payment.reference, payment.amountMinor);

    const outcomes = await Promise.all(buyers.map(({ payment }) => fulfilPayment(db, s.deps, payment.reference, now)));

    expect(outcomes.filter((o) => o === "paid")).toHaveLength(10);
    expect(outcomes.filter((o) => o === "refunding")).toHaveLength(15);
    expect((await tierOf(first.tier.id)).soldCount).toBe(10);
    const issued = await Promise.all(buyers.map(({ order }) => ticketsOf(order.id)));
    expect(issued.flat()).toHaveLength(10);
    expect(s.paystack.refunded).toHaveLength(15);
  });

  it("waits while Paystack hasn't settled the payment, and changes nothing", async () => {
    const s = services();
    const { order, payment } = await checkedOut(s);

    expect(await fulfilPayment(db, s.deps, payment.reference, now)).toBe("pending");
    s.paystack.transactions.set(payment.reference, { status: "failed" });
    expect(await fulfilPayment(db, s.deps, payment.reference, now)).toBe("failed");

    expect((await orderOf(order.id)).status).toBe("pending");
    expect(await ticketsOf(order.id)).toHaveLength(0);
    expect(s.paid).toEqual([]);
  });

  it("holds the order for review when Paystack's amount doesn't match", async () => {
    const s = services();
    const { order, payment } = await checkedOut(s);
    s.paystack.pay(payment.reference, 100);

    expect(await fulfilPayment(db, s.deps, payment.reference, now)).toBe("review");

    expect((await orderOf(order.id)).status).toBe("needs_review");
    expect(await ticketsOf(order.id)).toHaveLength(0);
  });

  it("refunds a second payment for an order that's already paid", async () => {
    const s = services();
    const first = await checkedOut(s);
    // The buyer went back and started another attempt, then paid both.
    await startCheckout(
      db,
      { ...s.deps, secret: "s".repeat(32), appUrl: "https://cronticket.test" },
      { reservationId: first.reservation.id, buyerName: "Tunde Bakare", buyerEmail: "tunde@example.com", buyerPhone: "+2348098765432", userId: null },
      now,
    );
    const attempts = await db.select().from(payments).where(eq(payments.orderId, first.order.id));
    for (const attempt of attempts) s.paystack.pay(attempt.reference, attempt.amountMinor);

    expect(await fulfilPayment(db, s.deps, attempts[0].reference, now)).toBe("paid");
    expect(await fulfilPayment(db, s.deps, attempts[1].reference, now)).toBe("refunding");

    expect((await orderOf(first.order.id)).status).toBe("paid");
    expect(await ticketsOf(first.order.id)).toHaveLength(2);
    expect(s.paystack.refunded).toEqual([attempts[1].reference]);
  });
});

describe("expireReservation", () => {
  it("gives up on an unpaid hold: order expired, attempts abandoned, promo use and stock returned", async () => {
    const s = services();
    const { order, payment, reservation } = await checkedOut(s, { promo: true });

    await expireReservation(db, s.deps, reservation.id, afterHold);

    const [held] = await db.select().from(bookingReservations).where(eq(bookingReservations.id, reservation.id));
    const [attempt] = await db.select().from(payments).where(eq(payments.id, payment.id));
    const [promo] = await db.select().from(promoCodes).where(eq(promoCodes.id, order.promoCodeId ?? ""));
    expect((await orderOf(order.id)).status).toBe("expired");
    expect(held.status).toBe("expired");
    expect(attempt.status).toBe("abandoned");
    expect(promo.usedCount).toBe(0);
    expect(s.released).toEqual([reservation.id]);
  });

  it("issues the tickets instead if the payment went through just before", async () => {
    const s = services();
    const { order, payment, reservation } = await checkedOut(s);
    s.paystack.pay(payment.reference, payment.amountMinor);

    await expireReservation(db, s.deps, reservation.id, afterHold);

    expect((await orderOf(order.id)).status).toBe("paid");
    expect(await ticketsOf(order.id)).toHaveLength(2);
    expect(s.released).toEqual([]);
  });

  it("leaves a hold alone until its time is up", async () => {
    const s = services();
    const { order, reservation } = await checkedOut(s);

    await expireReservation(db, s.deps, reservation.id, now);

    expect((await orderOf(order.id)).status).toBe("pending");
  });
});

describe("late payments", () => {
  it("still issues the tickets when the stock is there", async () => {
    const s = services();
    const { order, payment, reservation } = await checkedOut(s);
    await expireReservation(db, s.deps, reservation.id, afterHold);
    s.paystack.pay(payment.reference, payment.amountMinor);

    expect(await fulfilPayment(db, s.deps, payment.reference, afterHold)).toBe("paid");
    expect((await orderOf(order.id)).status).toBe("paid");
    expect(await ticketsOf(order.id)).toHaveLength(2);
  });

  // Phase 4 exit criterion.
  it("refunds in full when the tickets sold out in the meantime", async () => {
    const s = services();
    const { order, payment, reservation, tier } = await checkedOut(s, { quantity: 2, stock: 10 });
    await expireReservation(db, s.deps, reservation.id, afterHold);
    // Other buyers took the stock the expired hold gave back.
    await db.update(ticketTiers).set({ soldCount: 9 }).where(eq(ticketTiers.id, tier.id));
    s.paystack.pay(payment.reference, payment.amountMinor);

    expect(await fulfilPayment(db, s.deps, payment.reference, afterHold)).toBe("refunding");

    const [refund] = await db.select().from(refunds).where(eq(refunds.orderId, order.id));
    const [settled] = await db.select().from(payments).where(eq(payments.id, payment.id));
    expect((await orderOf(order.id)).status).toBe("needs_review");
    expect(settled.status).toBe("success");
    expect(refund).toMatchObject({ status: "pending", amountMinor: payment.amountMinor, providerRefundId: `rf_${payment.reference}` });
    expect(s.paystack.refunded).toEqual([payment.reference]);
    expect(await ticketsOf(order.id)).toHaveLength(0);
    expect((await tierOf(tier.id)).soldCount).toBe(9);
    expect(await db.select().from(ledgerEntries).where(eq(ledgerEntries.orderId, order.id))).toHaveLength(0);

    // Paystack confirms the refund.
    await handlePaystackEvent(db, s.deps, { event: "refund.processed", data: { transaction_reference: payment.reference, status: "processed" } }, afterHold);

    const [processed] = await db.select().from(refunds).where(eq(refunds.id, refund.id));
    expect(processed.status).toBe("processed");
    expect((await orderOf(order.id)).status).toBe("refunded");
  });
});

describe("free orders", () => {
  it("issues tickets at checkout with no payment and nothing owed to the organizer", async () => {
    const s = services();
    const { order, payment, redirectUrl, reservation } = await checkedOut(s, { priceMinor: 0, quantity: 3 });

    expect(redirectUrl).toBe(`https://cronticket.test/checkout/result?order=${order.reference}`);
    expect(order).toMatchObject({ status: "paid", totalMinor: 0, buyerFeeMinor: 0 });
    expect(payment).toBeUndefined();
    expect(s.paystack.initialized).toHaveLength(0);
    expect(await ticketsOf(order.id)).toHaveLength(3);
    expect(await db.select().from(ledgerEntries).where(eq(ledgerEntries.orderId, order.id))).toHaveLength(0);
    expect(s.converted).toEqual([reservation.id]);
    expect(s.paid).toEqual([order.id]);
  });
});
