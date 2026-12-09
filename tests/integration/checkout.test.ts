import { createHash } from "node:crypto";

import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { bookingReservations, orderItems, orders, payments, platformSettings, promoCodes } from "@/db/schema";
import { DEFAULT_PAYSTACK_FEE, paystackFee } from "@/features/checkout/pricing";
import { orderAccessKey, startCheckout } from "@/features/checkout/service";
import { HOLD_MS } from "@/features/reservations/service";
import { AppError } from "@/lib/errors";
import type { InitializeInput, Paystack } from "@/lib/paystack";

import { createEvent, createTier } from "../helpers/factories";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
const now = new Date();
const SECRET = "s".repeat(32);

// Records what would have been sent to Paystack; `fail` makes the next call fail like a timeout.
function fakePaystack() {
  const calls: InitializeInput[] = [];
  const paystack: Paystack & { calls: InitializeInput[]; fail: boolean } = {
    calls,
    fail: false,
    async initialize(input) {
      if (paystack.fail) throw new AppError("UPSTREAM", "Paystack unreachable");
      calls.push(input);
      return { authorizationUrl: `https://checkout.paystack.com/${input.reference}` };
    },
    async verify() {
      throw new Error("not used here");
    },
  };
  return paystack;
}

beforeAll(async () => {
  ({ db } = await createTestDb());
  await db.insert(platformSettings).values([
    { key: "commission_rate_bps", value: 500 },
    { key: "paystack_fee", value: DEFAULT_PAYSTACK_FEE },
  ]);
});

// A ₦10,000 tier and an active hold of `quantity` of it.
async function hold(quantity = 2, expiresAt = new Date(now.getTime() + HOLD_MS)) {
  const { event } = await createEvent(db);
  const tier = await createTier(db, event.id);
  const [reservation] = await db
    .insert(bookingReservations)
    .values({ eventId: event.id, items: [{ tierId: tier.id, quantity }], expiresAt })
    .returning();
  return { event, tier, reservation };
}

const buyer = { buyerName: "Tunde Bakare", buyerEmail: "tunde@example.com", buyerPhone: "+234 809 876 5432" };

function checkout(reservationId: string, paystack: Paystack, extra: { promoCode?: string; buyerEmail?: string } = {}) {
  return startCheckout(
    db,
    { paystack, secret: SECRET, appUrl: "https://cronticket.test" },
    { reservationId, ...buyer, ...extra, userId: null },
    now,
  );
}

const errorCode = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: { code?: string }) => error.code,
  );

async function promo(eventId: string, values: Partial<typeof promoCodes.$inferInsert> = {}) {
  const [row] = await db
    .insert(promoCodes)
    .values({ eventId, code: "LAGOS10", type: "percent", value: 10, ...values })
    .returning();
  return row;
}

describe("startCheckout", () => {
  it("creates a pending order priced on the server and sends Paystack that amount", async () => {
    const paystack = fakePaystack();
    const { reservation } = await hold(2);

    const { authorizationUrl } = await checkout(reservation.id, paystack);

    const [order] = await db.select().from(orders).where(eq(orders.reservationId, reservation.id));
    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    const [payment] = await db.select().from(payments).where(eq(payments.orderId, order.id));
    const [sent] = paystack.calls;

    expect(order).toMatchObject({ status: "pending", subtotalMinor: 2_000_000, commissionRateBps: 500, buyerEmail: "tunde@example.com" });
    // The organizer's ₦20,000 and the ₦1,000 commission are left after Paystack's fee.
    expect(order.totalMinor - paystackFee(order.totalMinor, DEFAULT_PAYSTACK_FEE)).toBe(2_100_000);
    expect(items).toMatchObject([{ tierName: "Regular", unitPriceMinor: 1_000_000, quantity: 2 }]);
    expect(payment).toMatchObject({ status: "pending", amountMinor: order.totalMinor });
    expect(sent).toMatchObject({ amountMinor: order.totalMinor, currency: "NGN", reference: payment.reference });
    expect(sent.callbackUrl).toBe(`https://cronticket.test/checkout/result?reference=${payment.reference}`);
    expect(authorizationUrl).toBe(`https://checkout.paystack.com/${payment.reference}`);
    expect(order.accessKeyHash).toBe(
      createHash("sha256").update(orderAccessKey(order.reference, SECRET)).digest("hex"),
    );
  });

  it("reuses the order on a second attempt and opens a new payment", async () => {
    const paystack = fakePaystack();
    const { reservation } = await hold();

    await checkout(reservation.id, paystack);
    await checkout(reservation.id, paystack, { buyerEmail: "tunde.b@example.com" });

    const placed = await db.select().from(orders).where(eq(orders.reservationId, reservation.id));
    const attempts = await db.select().from(payments).where(eq(payments.orderId, placed[0].id));
    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, placed[0].id));
    expect(placed).toHaveLength(1);
    expect(placed[0].buyerEmail).toBe("tunde.b@example.com");
    // The first attempt stays pending: the buyer may have paid it in another tab.
    expect(attempts.map((p) => p.status)).toEqual(["pending", "pending"]);
    expect(new Set(attempts.map((p) => p.reference)).size).toBe(2);
    expect(items).toHaveLength(1);
  });

  it("applies a promo code and claims one use, even across attempts", async () => {
    const paystack = fakePaystack();
    const { event, reservation } = await hold(2);
    const code = await promo(event.id);

    await checkout(reservation.id, paystack, { promoCode: "LAGOS10" });
    await checkout(reservation.id, paystack, { promoCode: "LAGOS10" });

    const [order] = await db.select().from(orders).where(eq(orders.reservationId, reservation.id));
    const [stored] = await db.select().from(promoCodes).where(eq(promoCodes.id, code.id));
    expect(order).toMatchObject({ discountMinor: 200_000, promoCodeId: code.id });
    expect(stored.usedCount).toBe(1);
  });

  it("gives the promo use back when the buyer drops the code", async () => {
    const paystack = fakePaystack();
    const { event, reservation } = await hold();
    const code = await promo(event.id);

    await checkout(reservation.id, paystack, { promoCode: "LAGOS10" });
    await checkout(reservation.id, paystack);

    const [stored] = await db.select().from(promoCodes).where(eq(promoCodes.id, code.id));
    expect(stored.usedCount).toBe(0);
  });

  it("refuses a used-up promo code and creates nothing", async () => {
    const { event, reservation } = await hold();
    await promo(event.id, { maxUses: 1, usedCount: 1 });

    await expect(checkout(reservation.id, fakePaystack(), { promoCode: "LAGOS10" })).rejects.toThrow("fully used");
    expect(await db.select().from(orders).where(eq(orders.reservationId, reservation.id))).toHaveLength(0);
  });

  it("refuses a hold that has ended or was released", async () => {
    const ended = await hold(1, new Date(now.getTime() + 60_000));
    const released = await hold(1);
    await db.update(bookingReservations).set({ status: "released" }).where(eq(bookingReservations.id, released.reservation.id));

    expect(await errorCode(checkout(ended.reservation.id, fakePaystack()))).toBe("CONFLICT");
    expect(await errorCode(checkout(released.reservation.id, fakePaystack()))).toBe("CONFLICT");
  });

  it("refuses to reopen a completed order", async () => {
    const { reservation } = await hold();
    await checkout(reservation.id, fakePaystack());
    await db.update(orders).set({ status: "paid" }).where(eq(orders.reservationId, reservation.id));

    expect(await errorCode(checkout(reservation.id, fakePaystack()))).toBe("CONFLICT");
  });

  it("marks the attempt failed when Paystack can't be reached, and allows a retry", async () => {
    const paystack = fakePaystack();
    const { reservation } = await hold();

    paystack.fail = true;
    expect(await errorCode(checkout(reservation.id, paystack))).toBe("UPSTREAM");
    paystack.fail = false;
    await checkout(reservation.id, paystack);

    const [order] = await db.select().from(orders).where(eq(orders.reservationId, reservation.id));
    const attempts = await db.select().from(payments).where(eq(payments.orderId, order.id));
    expect(order.status).toBe("pending");
    expect(attempts.map((p) => p.status).sort()).toEqual(["failed", "pending"]);
  });
});
