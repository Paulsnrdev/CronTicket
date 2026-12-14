import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { auditLogs, bookingReservations, orders, payments, platformSettings, refunds, ticketTiers, users } from "@/db/schema";
import { listAuditLog } from "@/features/admin/audit";
import { attentionCounts, dailyPlatformSales, owedToOrganizers, refundedSince } from "@/features/admin/overview";
import { readAuditFilters } from "@/features/admin/schemas";
import { DEFAULT_PAYSTACK_FEE } from "@/features/checkout/pricing";
import { startCheckout } from "@/features/checkout/service";
import { fulfilPayment } from "@/features/payments/fulfilment";
import { HOLD_MS } from "@/features/reservations/service";

import { createEvent, createUser } from "../helpers/factories";
import { fakePaystack } from "../helpers/fake-paystack";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;

beforeAll(async () => {
  ({ db } = await createTestDb());
  await db.insert(platformSettings).values([
    { key: "commission_rate_bps", value: 450 },
    { key: "commission_flat_minor", value: 10_000 },
    { key: "paystack_fee", value: DEFAULT_PAYSTACK_FEE },
  ]);
});

// 2 × ₦10,000 paid at `paidAt`; the buyer pays the commission of ₦550 a ticket.
async function sell(paidAt: Date) {
  const { event } = await createEvent(db);
  const [tier] = await db.insert(ticketTiers).values({ eventId: event.id, name: "Regular", priceMinor: 1_000_000, quantity: 100 }).returning();
  const [hold] = await db
    .insert(bookingReservations)
    .values({ eventId: event.id, items: [{ tierId: tier.id, quantity: 2 }], expiresAt: new Date(paidAt.getTime() + HOLD_MS) })
    .returning();
  const paystack = fakePaystack();
  const deps = { paystack, convertHold: async () => {}, releaseHold: async () => {}, orderPaid: () => {} };
  await startCheckout(
    db,
    { ...deps, secret: "s".repeat(32), appUrl: "https://cronticket.test" },
    { reservationId: hold.id, buyerName: "Tunde Bakare", buyerEmail: "tunde@example.com", buyerPhone: "+2348098765432", userId: null },
    paidAt,
  );
  const [payment] = await db.select().from(payments).where(eq(payments.reference, paystack.initialized[0].reference));
  paystack.pay(payment.reference, payment.amountMinor);
  await fulfilPayment(db, deps, payment.reference, paidAt);
  return { orderId: payment.orderId, paymentId: payment.id };
}

describe("the admin overview", () => {
  it("adds up sales per Lagos day, leaves refunded orders out, and totals what organizers are owed", async () => {
    // 23:30 UTC on 1 March is 00:30 on 2 March in Lagos.
    await sell(new Date("2027-03-01T23:30:00Z"));
    const refunded = await sell(new Date("2027-03-02T12:00:00Z"));
    await db.update(orders).set({ status: "refunded" }).where(eq(orders.id, refunded.orderId));
    await db.insert(refunds).values({ orderId: refunded.orderId, paymentId: refunded.paymentId, amountMinor: 2_000_000, reason: "Test", status: "processed", processedAt: new Date("2027-03-03T09:00:00Z") });

    const daily = await dailyPlatformSales(db);
    expect([...daily.keys()]).toEqual(["2027-03-02"]);
    // 4.5% of ₦20,000 = ₦900, + ₦100 × 2 = ₦1,100 commission.
    expect(daily.get("2027-03-02")).toEqual({ orders: 1, tickets: 2, grossMinor: 2_000_000, commissionMinor: 110_000 });

    expect(await refundedSince(db, null)).toBe(2_000_000);
    expect(await refundedSince(db, new Date("2027-03-04T00:00:00Z"))).toBe(0);
    // Both sales were credited as pending (the refund's ledger entry is posted by the webhook, not here).
    expect(await owedToOrganizers(db)).toBe(4_000_000);
  });

  it("counts the work waiting in each queue", async () => {
    const before = await attentionCounts(db);
    const { orderId, paymentId } = await sell(new Date("2027-03-05T10:00:00Z"));
    await db.insert(refunds).values({ orderId, paymentId, amountMinor: 2_000_000, reason: "Not confirmed" });
    await db.update(orders).set({ status: "needs_review" }).where(eq(orders.id, orderId));
    const after = await attentionCounts(db);
    expect(after.refundsToCheck).toBe(before.refundsToCheck + 1);
    expect(after.ordersToReview).toBe(before.ordersToReview + 1);
  });
});

describe("the audit log", () => {
  it("filters by area, by who did it, and by record", async () => {
    const admin = await createUser(db);
    await db.update(users).set({ name: "Folake 100% Admin" }).where(eq(users.id, admin.id));
    const eventId = crypto.randomUUID();
    await db.insert(auditLogs).values([
      { actorId: admin.id, action: "payout.approved", targetType: "payout", targetId: crypto.randomUUID() },
      { actorId: admin.id, action: "event.approved", targetType: "event", targetId: eventId },
      { actorId: null, action: "payout.paid", targetType: "payout", targetId: crypto.randomUUID() },
      { actorId: admin.id, action: "event.featured", targetType: "event", targetId: eventId },
    ]);
    const actions = async (params: Record<string, string>) => (await listAuditLog(db, readAuditFilters(params))).entries.map((e) => e.action).sort();

    expect(await actions({ area: "money" })).toEqual(["payout.approved", "payout.paid"]);
    expect(await actions({ area: "money", actor: "100% ad" })).toEqual(["payout.approved"]);
    expect(await actions({ actor: admin.email.toUpperCase() })).toEqual(["event.approved", "event.featured", "payout.approved"]);
    expect(await actions({ target: eventId })).toEqual(["event.approved", "event.featured"]);
    expect(readAuditFilters({ area: "constructor", target: "'; drop table", page: "0" })).toEqual({ area: "all", actor: "", target: "", page: 1 });
  });
});
