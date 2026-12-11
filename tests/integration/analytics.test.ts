import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { bookingReservations, eventDailyStats, orderItems, orders, ticketTiers } from "@/db/schema";
import { dailySales, eventSales, salesByEvent, salesByTier } from "@/features/analytics/queries";
import { dailyViews, saveDailyViews } from "@/features/analytics/views";

import { createEvent, createOrganizer, createTier } from "../helpers/factories";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;

beforeAll(async () => {
  ({ db } = await createTestDb());
});

type Sale = {
  units: number;
  discount?: number;
  commission?: number;
  buyerFee?: number;
  feeBearer?: "buyer" | "organizer";
  status?: "paid" | "pending";
  complimentary?: boolean;
  paidAt?: Date;
};

// An order for `units` of a ₦10,000 tier, with the amounts given (kobo).
async function sale(eventId: string, tierId: string, s: Sale) {
  const subtotal = s.complimentary ? 0 : s.units * 1_000_000;
  const discount = s.discount ?? 0;
  const buyerFee = s.buyerFee ?? 0;
  const [reservation] = await db
    .insert(bookingReservations)
    .values({ eventId, items: [{ tierId, quantity: s.units }], expiresAt: new Date(), status: "converted" })
    .returning();
  const [order] = await db
    .insert(orders)
    .values({
      reference: `CT-${randomUUID().slice(0, 8).toUpperCase()}`,
      eventId,
      reservationId: reservation.id,
      buyerName: "Tunde Bakare",
      buyerEmail: "tunde@example.com",
      buyerPhone: "+2348098765432",
      currency: "NGN",
      subtotalMinor: subtotal,
      discountMinor: discount,
      buyerFeeMinor: buyerFee,
      totalMinor: subtotal - discount + buyerFee,
      commissionRateBps: 450,
      commissionMinor: s.commission ?? 0,
      feeBearer: s.feeBearer ?? "buyer",
      isComplimentary: s.complimentary ?? false,
      status: s.status ?? "paid",
      paidAt: s.paidAt ?? new Date("2027-02-01T10:00:00Z"),
      accessKeyHash: "test-hash",
    })
    .returning();
  await db.insert(orderItems).values({
    orderId: order.id,
    tierId,
    tierName: "Regular",
    unitPriceMinor: s.complimentary ? 0 : 1_000_000,
    ticketsPerUnit: 1,
    quantity: s.units,
  });
}

// A: buyer pays the fees; 2 tickets with ₦2,000 off, ₦1,000 commission and ₦600 processing.
// B: the organizer absorbs the ₦550 commission; the buyer pays ₦300 processing.
// Plus a checkout still pending and 3 complimentary tickets, neither of which is a sale.
async function fixture() {
  const { event, organizer } = await createEvent(db);
  const tier = await createTier(db, event.id, 100);
  await db.update(ticketTiers).set({ soldCount: 6 }).where(eq(ticketTiers.id, tier.id));
  await sale(event.id, tier.id, { units: 2, discount: 200_000, commission: 100_000, buyerFee: 160_000, paidAt: new Date("2027-01-31T22:30:00Z") });
  await sale(event.id, tier.id, { units: 1, commission: 55_000, buyerFee: 30_000, feeBearer: "organizer", paidAt: new Date("2027-01-31T23:30:00Z") });
  await sale(event.id, tier.id, { units: 4, status: "pending" });
  await sale(event.id, tier.id, { units: 3, complimentary: true });
  return { event, organizer, tier };
}

describe("event analytics", () => {
  it("adds up the money from the order snapshots", async () => {
    const { event, organizer } = await fixture();
    expect(await eventSales(db, organizer.id, event.id)).toEqual({
      orders: 2,
      grossMinor: 1_800_000 + 1_000_000,
      discountMinor: 200_000,
      commissionMinor: 155_000,
      processingMinor: 60_000 + 30_000,
      // B's commission comes out of the organizer's share; A's was paid by the buyer.
      netMinor: 1_800_000 + 945_000,
    });

    const other = await createOrganizer(db);
    expect((await eventSales(db, other.id, event.id)).orders).toBe(0);
  });

  it("splits ticket types into sold, complimentary and left", async () => {
    const { event, organizer, tier } = await fixture();
    expect(await salesByTier(db, organizer.id, event.id)).toEqual([
      { tierId: tier.id, name: "Regular", quantity: 100, sold: 3, complimentary: 3, revenueMinor: 3_000_000, left: 94 },
    ]);
  });

  it("groups sales by day on the event's clock", async () => {
    const { event, organizer } = await fixture();
    // 22:30 UTC is 23:30 in Lagos on the 31st; 23:30 UTC is already 1 February there.
    expect(Object.fromEntries(await dailySales(db, organizer.id, event.id, "Africa/Lagos"))).toEqual({
      "2027-01-31": { orders: 1, grossMinor: 1_800_000, units: 2 },
      "2027-02-01": { orders: 1, grossMinor: 1_000_000, units: 1 },
    });
  });

  it("lists every event of the organizer, sold or not", async () => {
    const { event, organizer } = await fixture();
    const rows = await salesByEvent(db, organizer.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: event.id, orders: 2, grossMinor: 2_800_000, netMinor: 2_745_000 });
  });
});

describe("page views", () => {
  it("stores a day's counts, replacing rather than adding, and skips unknown events", async () => {
    const { event } = await createEvent(db);
    expect(await saveDailyViews(db, "2027-02-01", [[event.id, 12], [randomUUID(), 99]])).toBe(1);
    expect(await saveDailyViews(db, "2027-02-01", [[event.id, 15]])).toBe(1);
    const stored = await db.select().from(eventDailyStats).where(eq(eventDailyStats.eventId, event.id));
    expect(stored).toEqual([{ eventId: event.id, day: "2027-02-01", views: 15 }]);
  });

  it("takes older days from Postgres and recent ones from the live counts, never both", async () => {
    const { event } = await createEvent(db);
    await saveDailyViews(db, "2027-01-20", [[event.id, 40]]);
    await saveDailyViews(db, "2027-02-01", [[event.id, 7]]);
    const recent = new Map([
      ["2027-02-01", 9],
      ["2027-02-02", 0],
    ]);
    expect(Object.fromEntries(await dailyViews(db, event.id, "2027-01-26", recent))).toEqual({ "2027-01-20": 40, "2027-02-01": 9 });
  });
});
