import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { bookingReservations, events, ledgerEntries, orderItems, orders, payments, platformSettings, refundRequests, refunds, tickets, ticketTiers } from "@/db/schema";
import { DEFAULT_PAYSTACK_FEE } from "@/features/checkout/pricing";
import { startCheckout } from "@/features/checkout/service";
import { orderAccessKey } from "@/features/orders/access";
import { fulfilPayment } from "@/features/payments/fulfilment";
import { handlePaystackEvent } from "@/features/payments/webhook";
import { approveRequest, declineRequest, markRefundFailed, refundOrder, requestRefund } from "@/features/refunds/service";
import { HOLD_MS } from "@/features/reservations/service";
import type { EmailMessage } from "@/lib/email/templates";
import { AppError } from "@/lib/errors";

import { createEvent, createUser } from "../helpers/factories";
import { fakePaystack, fakeTransfers } from "../helpers/fake-paystack";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
let adminId: string;
const SECRET = "s".repeat(32);
// The factory's events start on 14 March 2027: 13 days after this.
const now = new Date("2027-03-01T10:00:00Z");

beforeAll(async () => {
  ({ db } = await createTestDb());
  adminId = (await createUser(db)).id;
  await db.insert(platformSettings).values([
    { key: "commission_rate_bps", value: 450 },
    { key: "commission_flat_minor", value: 10_000 },
    { key: "paystack_fee", value: DEFAULT_PAYSTACK_FEE },
  ]);
});

function services() {
  const paystack = fakePaystack();
  const sent: EmailMessage[] = [];
  return { paystack, sent, deps: { paystack, send: async (message: EmailMessage) => void sent.push(message), appUrl: "https://cronticket.test", orderSecret: SECRET } };
}

// A real order through checkout and fulfilment: 2 × ₦10,000, paid now.
async function paidOrder(options: { policy?: "no_refunds" | "until_7_days"; feeBearer?: "buyer" | "organizer" } = {}) {
  const { event, organizer } = await createEvent(db);
  await db.update(events).set({ refundPolicy: options.policy ?? "until_7_days", feeBearer: options.feeBearer ?? "buyer" }).where(eq(events.id, event.id));
  const [tier] = await db.insert(ticketTiers).values({ eventId: event.id, name: "Regular", priceMinor: 1_000_000, quantity: 100 }).returning();
  const [hold] = await db
    .insert(bookingReservations)
    .values({ eventId: event.id, items: [{ tierId: tier.id, quantity: 2 }], expiresAt: new Date(now.getTime() + HOLD_MS) })
    .returning();
  const paystack = fakePaystack();
  const deps = { paystack, convertHold: async () => {}, releaseHold: async () => {}, orderPaid: () => {} };
  await startCheckout(
    db,
    { ...deps, secret: SECRET, appUrl: "https://cronticket.test" },
    { reservationId: hold.id, buyerName: "Tunde Bakare", buyerEmail: "tunde@example.com", buyerPhone: "+2348098765432", userId: null },
    now,
  );
  const [payment] = await db.select().from(payments).where(eq(payments.reference, paystack.initialized[0].reference));
  paystack.pay(payment.reference, payment.amountMinor);
  expect(await fulfilPayment(db, deps, payment.reference, now)).toBe("paid");
  const [order] = await db.select().from(orders).where(eq(orders.id, payment.orderId));
  return { order, payment, organizer, link: { reference: order.reference, key: orderAccessKey(order.reference, SECRET) } };
}

const orderTickets = (orderId: string) =>
  db
    .select({ id: tickets.id, status: tickets.status, tokenVersion: tickets.tokenVersion })
    .from(tickets)
    .innerJoin(orderItems, eq(orderItems.id, tickets.orderItemId))
    .where(eq(orderItems.orderId, orderId));

const refundEntries = (orderId: string) => db.select().from(ledgerEntries).where(and(eq(ledgerEntries.orderId, orderId), eq(ledgerEntries.type, "refund")));

function webhookDeps(paystack: ReturnType<typeof fakePaystack>) {
  return { paystack, convertHold: async () => {}, orderPaid: () => {}, payouts: { transfers: fakeTransfers(), send: async () => {}, appUrl: "https://cronticket.test" } };
}

// Paystack gives every refund event its own id; webhook_events skips one it has seen.
let eventId = 0;
const refundWebhook = (paymentReference: string, status: "processed" | "failed") => ({
  event: `refund.${status}`,
  data: { id: ++eventId, transaction_reference: paymentReference, status },
});

async function expectError(promise: Promise<unknown>, code: string) {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

describe("an admin refund", () => {
  it("returns the ticket price, cancels the tickets at once, and takes the organizer's share back when Paystack confirms", async () => {
    const { order, payment } = await paidOrder();
    const s = services();

    expect(await refundOrder(db, s.deps, adminId, order.id, "Organizer asked", now)).toBe("started");
    // 2 × ₦10,000, no discount: ₦20,000. The buyer's fees aren't part of it.
    expect(s.paystack.refunded).toEqual([payment.reference]);
    expect(s.paystack.refundAmounts).toEqual([2_000_000]);
    expect((await orderTickets(order.id)).map((t) => [t.status, t.tokenVersion])).toEqual([
      ["refunded", 2],
      ["refunded", 2],
    ]);
    const [refund] = await db.select().from(refunds).where(eq(refunds.orderId, order.id));
    expect(refund).toMatchObject({ amountMinor: 2_000_000, status: "pending", reversesSale: true, initiatedBy: adminId, providerRefundId: `rf_${payment.reference}` });
    expect(s.sent).toMatchObject([{ to: "tunde@example.com", subject: "Your ₦20,000 refund is on its way" }]);

    // Until Paystack confirms, the order and the organizer's balance are untouched.
    expect((await db.select().from(orders).where(eq(orders.id, order.id)))[0].status).toBe("paid");
    expect(await refundEntries(order.id)).toHaveLength(0);
    await expectError(refundOrder(db, s.deps, adminId, order.id, "Again", now), "CONFLICT");

    await handlePaystackEvent(db, webhookDeps(s.paystack), refundWebhook(payment.reference, "processed"), now);
    expect((await db.select().from(orders).where(eq(orders.id, order.id)))[0].status).toBe("refunded");
    expect(await refundEntries(order.id)).toMatchObject([{ bucket: "available", amountMinor: -2_000_000, refundId: refund.id }]);

    // A second event for the same refund changes nothing.
    await handlePaystackEvent(db, webhookDeps(s.paystack), refundWebhook(payment.reference, "processed"), now);
    expect(await refundEntries(order.id)).toHaveLength(1);
  });

  it("takes back only the organizer's share when they absorbed the commission", async () => {
    const { order, payment } = await paidOrder({ feeBearer: "organizer" });
    const s = services();
    await refundOrder(db, s.deps, adminId, order.id, "Organizer asked", now);
    expect(s.paystack.refundAmounts).toEqual([2_000_000]);

    await handlePaystackEvent(db, webhookDeps(s.paystack), refundWebhook(payment.reference, "processed"), now);
    // ₦20,000 less the commission of 4.5% + ₦100 per ticket (₦900 + ₦200): ₦18,900.
    expect(await refundEntries(order.id)).toMatchObject([{ amountMinor: -1_890_000 }]);
  });

  it("leaves a refund Paystack didn't confirm pending, until an admin marks it failed", async () => {
    const { order, payment } = await paidOrder();
    const s = services();
    s.paystack.failRefund = true;

    expect(await refundOrder(db, s.deps, adminId, order.id, "Organizer asked", now)).toBe("unconfirmed");
    const [refund] = await db.select().from(refunds).where(eq(refunds.orderId, order.id));
    expect(refund).toMatchObject({ status: "pending", providerRefundId: null });
    expect(s.sent).toHaveLength(0);
    await expectError(refundOrder(db, s.deps, adminId, order.id, "Retry", now), "CONFLICT");

    await markRefundFailed(db, adminId, refund.id);
    await expectError(markRefundFailed(db, adminId, refund.id), "CONFLICT");
    s.paystack.failRefund = false;
    expect(await refundOrder(db, s.deps, adminId, order.id, "Retry", now)).toBe("started");
    expect(s.paystack.refunded).toEqual([payment.reference]);
  });

  it("can't mark a refund Paystack accepted as failed, and a failed webhook leaves the balance alone", async () => {
    const { order, payment } = await paidOrder();
    const s = services();
    await refundOrder(db, s.deps, adminId, order.id, "Organizer asked", now);
    const [refund] = await db.select().from(refunds).where(eq(refunds.orderId, order.id));
    await expectError(markRefundFailed(db, adminId, refund.id), "CONFLICT");

    await handlePaystackEvent(db, webhookDeps(s.paystack), refundWebhook(payment.reference, "failed"), now);
    expect((await db.select().from(refunds).where(eq(refunds.id, refund.id)))[0].status).toBe("failed");
    expect((await db.select().from(orders).where(eq(orders.id, order.id)))[0].status).toBe("paid");
    expect(await refundEntries(order.id)).toHaveLength(0);
  });

  it("refuses orders that weren't paid for", async () => {
    const { order } = await paidOrder();
    await db.update(orders).set({ isComplimentary: true }).where(eq(orders.id, order.id));
    await expectError(refundOrder(db, services().deps, adminId, order.id, "Comp", now), "CONFLICT");
    await expectError(refundOrder(db, services().deps, adminId, crypto.randomUUID(), "Missing", now), "NOT_FOUND");
  });
});

describe("a buyer's refund request", () => {
  it("is made from the order link and refunded when an admin approves it", async () => {
    const { order, link } = await paidOrder();
    const s = services();

    await expectError(requestRefund(db, { ...link, key: orderAccessKey("CT-OTHER", SECRET) }, "Can't travel any more.", now), "NOT_FOUND");
    await requestRefund(db, link, "Can't travel any more.", now);
    await expectError(requestRefund(db, link, "Asking twice.", now), "CONFLICT");

    const [request] = await db.select().from(refundRequests).where(eq(refundRequests.orderId, order.id));
    expect(await approveRequest(db, s.deps, adminId, request.id, now)).toBe("started");
    expect((await db.select().from(refundRequests).where(eq(refundRequests.id, request.id)))[0]).toMatchObject({ status: "approved", decidedBy: adminId });
    expect((await db.select().from(refunds).where(eq(refunds.orderId, order.id)))[0].reason).toBe("Buyer request: Can't travel any more.");
    await expectError(approveRequest(db, s.deps, adminId, request.id, now), "CONFLICT");
    await expectError(requestRefund(db, link, "Once more.", now), "CONFLICT");
  });

  it("is declined with a note the buyer gets, and can be asked again", async () => {
    const { order, link } = await paidOrder();
    const s = services();
    await requestRefund(db, link, "Can't travel any more.", now);
    const [request] = await db.select().from(refundRequests).where(eq(refundRequests.orderId, order.id));

    await declineRequest(db, s.deps, adminId, request.id, "The event is going ahead as planned.", now);
    expect(s.sent).toMatchObject([{ to: "tunde@example.com", subject: `Your refund request for ${order.reference}` }]);
    expect(s.sent[0].text).toContain("The event is going ahead as planned.");
    expect((await orderTickets(order.id)).every((t) => t.status === "valid")).toBe(true);
    await expectError(declineRequest(db, s.deps, adminId, request.id, "Twice.", now), "CONFLICT");

    await requestRefund(db, link, "Something changed since.", now);
  });

  it("is only possible under the 7-day policy, before the deadline, with no ticket used", async () => {
    const strict = await paidOrder({ policy: "no_refunds" });
    await expectError(requestRefund(db, strict.link, "Can't travel any more.", now), "CONFLICT");

    const late = await paidOrder();
    await expectError(requestRefund(db, late.link, "Can't travel any more.", new Date("2027-03-08T10:00:00Z")), "CONFLICT");

    const used = await paidOrder();
    const [ticket] = await orderTickets(used.order.id);
    await db.update(tickets).set({ checkedInAt: now }).where(eq(tickets.id, ticket.id));
    await expectError(requestRefund(db, used.link, "Can't travel any more.", now), "CONFLICT");
  });
});
