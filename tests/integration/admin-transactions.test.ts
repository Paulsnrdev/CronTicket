import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { auditLogs, bookingReservations, orders, payments, platformSettings, ticketTiers } from "@/db/schema";
import { readTransactionFilters } from "@/features/admin/schemas";
import { listTransactions, recheckPayment } from "@/features/admin/transactions";
import { DEFAULT_PAYSTACK_FEE } from "@/features/checkout/pricing";
import { startCheckout } from "@/features/checkout/service";
import { HOLD_MS } from "@/features/reservations/service";
import { AppError } from "@/lib/errors";

import { createEvent, createUser } from "../helpers/factories";
import { fakePaystack } from "../helpers/fake-paystack";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
let adminId: string;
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

// A checkout left on Paystack's page: the payment is pending until someone asks Paystack.
async function checkout(buyerEmail: string) {
  const { event } = await createEvent(db);
  const [tier] = await db.insert(ticketTiers).values({ eventId: event.id, name: "Regular", priceMinor: 500_000, quantity: 10 }).returning();
  const [hold] = await db
    .insert(bookingReservations)
    .values({ eventId: event.id, items: [{ tierId: tier.id, quantity: 1 }], expiresAt: new Date(now.getTime() + HOLD_MS) })
    .returning();
  const paystack = fakePaystack();
  const paid: string[] = [];
  const deps = { paystack, convertHold: async () => {}, releaseHold: async () => {}, orderPaid: (orderId: string) => void paid.push(orderId) };
  await startCheckout(
    db,
    { ...deps, secret: "s".repeat(32), appUrl: "https://cronticket.test" },
    { reservationId: hold.id, buyerName: "Tunde Bakare", buyerEmail, buyerPhone: "+2348098765432", userId: null },
    now,
  );
  const [payment] = await db.select().from(payments).where(eq(payments.reference, paystack.initialized[0].reference));
  const [order] = await db.select().from(orders).where(eq(orders.id, payment.orderId));
  return { payment, order, paystack, deps, paid };
}

const filters = (params: Record<string, string>) => readTransactionFilters(params);

describe("the transactions list", () => {
  it("filters by view and finds a payment by order reference, payment reference or email", async () => {
    const unpaid = await checkout(`grace_${crypto.randomUUID().slice(0, 6)}@example.com`);
    const paid = await checkout(`kemi-${crypto.randomUUID().slice(0, 6)}@example.com`);
    paid.paystack.pay(paid.payment.reference, paid.payment.amountMinor);
    await recheckPayment(db, paid.deps, adminId, paid.payment.id, now);

    const ids = async (params: Record<string, string>) => (await listTransactions(db, filters(params))).transactions.map((t) => t.id);
    expect(await ids({ q: unpaid.order.reference.toLowerCase() })).toEqual([unpaid.payment.id]);
    expect(await ids({ q: paid.payment.reference })).toEqual([paid.payment.id]);
    expect(await ids({ q: unpaid.order.buyerEmail.slice(0, 8).toUpperCase() })).toEqual([unpaid.payment.id]);
    // "_" is a literal, not a LIKE wildcard: "grace-" doesn't match "grace_".
    expect(await ids({ q: "grace-" })).toEqual([]);

    expect(await ids({ view: "paid" })).toContain(paid.payment.id);
    expect(await ids({ view: "paid" })).not.toContain(unpaid.payment.id);
    expect(await ids({ view: "unpaid" })).toContain(unpaid.payment.id);
    expect(await ids({ view: "unpaid" })).not.toContain(paid.payment.id);
    expect(filters({ view: "toString", page: "-3" })).toMatchObject({ view: "all", page: 1 });
  });
});

describe("checking a payment with Paystack", () => {
  it("settles a payment Paystack took, audits it, and refuses one that's already settled", async () => {
    const { payment, order, paystack, deps, paid } = await checkout("tunde@example.com");

    expect(await recheckPayment(db, deps, adminId, payment.id, now)).toBe("pending");
    paystack.pay(payment.reference, payment.amountMinor);
    expect(await recheckPayment(db, deps, adminId, payment.id, now)).toBe("paid");
    expect((await db.select().from(orders).where(eq(orders.id, order.id)))[0].status).toBe("paid");
    expect(paid).toEqual([order.id]);

    const audit = await db.select().from(auditLogs).where(eq(auditLogs.targetId, payment.id));
    expect(audit.map((a) => (a.metadata as { outcome: string }).outcome).sort()).toEqual(["paid", "pending"]);

    const error = await recheckPayment(db, deps, adminId, payment.id, now).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe("CONFLICT");
  });
});
