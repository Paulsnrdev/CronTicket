import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { bookingReservations, orders, platformSettings, ticketTiers } from "@/db/schema";
import { DEFAULT_PAYSTACK_FEE } from "@/features/checkout/pricing";
import { startCheckout } from "@/features/checkout/service";
import { embedHoldKey, embedHoldKeyMatches } from "@/features/embed/hold-key";
import { embedUrl, readTheme } from "@/features/embed/theme";
import { orderAccessKey } from "@/features/orders/access";
import { getGuestOrderStatus, getReservationOrder } from "@/features/orders/queries";
import { HOLD_MS } from "@/features/reservations/service";

import { createEvent, createTier } from "../helpers/factories";
import { fakePaystack } from "../helpers/fake-paystack";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
const now = new Date();
const SECRET = "s".repeat(32);
const buyer = { buyerName: "Tunde Bakare", buyerEmail: "tunde@example.com", buyerPhone: "+234 809 876 5432" };

beforeAll(async () => {
  ({ db } = await createTestDb());
  await db.insert(platformSettings).values([
    { key: "commission_rate_bps", value: 500 },
    { key: "commission_flat_minor", value: 10_000 },
    { key: "paystack_fee", value: DEFAULT_PAYSTACK_FEE },
  ]);
});

async function hold(priceMinor?: number) {
  const { event } = await createEvent(db);
  const tier = await createTier(db, event.id);
  if (priceMinor !== undefined) await db.update(ticketTiers).set({ priceMinor }).where(eq(ticketTiers.id, tier.id));
  const [reservation] = await db
    .insert(bookingReservations)
    .values({ eventId: event.id, items: [{ tierId: tier.id, quantity: 1 }], expiresAt: new Date(now.getTime() + HOLD_MS) })
    .returning();
  return reservation;
}

function checkout(reservationId: string) {
  return startCheckout(
    db,
    { paystack: fakePaystack(), convertHold: async () => {}, orderPaid: () => {}, secret: SECRET, appUrl: "https://cronticket.test" },
    { reservationId, ...buyer, userId: null },
    now,
  );
}

describe("embed hold key", () => {
  const id = "3f1c2a7e-8b4d-4c1e-9a6f-2d5b7c8e9f01";
  const other = "9a6f2d5b-7c8e-4f01-8b4d-3f1c2a7e4c1e";

  it("opens only the hold it was made for", () => {
    const key = embedHoldKey(id, SECRET);
    expect(embedHoldKeyMatches(id, key, SECRET)).toBe(true);
    expect(embedHoldKeyMatches(other, key, SECRET)).toBe(false);
  });

  it("refuses a changed, empty or foreign key", () => {
    const key = embedHoldKey(id, SECRET);
    expect(embedHoldKeyMatches(id, `${key.slice(0, -1)}${key.endsWith("A") ? "B" : "A"}`, SECRET)).toBe(false);
    expect(embedHoldKeyMatches(id, "", SECRET)).toBe(false);
    expect(embedHoldKeyMatches(id, embedHoldKey(id, "t".repeat(32)), SECRET)).toBe(false);
  });

  it("isn't the order link key, so one can't stand in for the other", () => {
    expect(embedHoldKey(id, SECRET)).not.toBe(orderAccessKey(id, SECRET));
  });
});

describe("embed theme", () => {
  it("accepts light and dark and falls back to the device", () => {
    expect(readTheme("dark")).toBe("dark");
    expect(readTheme("light")).toBe("light");
    expect(readTheme("purple")).toBe("auto");
    expect(readTheme(["dark"])).toBe("auto");
  });

  it("keeps the theme in embed links, and leaves it out when it follows the device", () => {
    expect(embedUrl("/embed/afro-night", "dark", { key: "abc" })).toBe("/embed/afro-night?key=abc&theme=dark");
    expect(embedUrl("/embed/afro-night", "auto")).toBe("/embed/afro-night");
  });
});

describe("embed checkout", () => {
  it("tells the embed which order it started, and whether it needs paying", async () => {
    const paid = await checkout((await hold()).id);
    expect(paid).toMatchObject({ free: false, orderReference: expect.stringMatching(/^CT-/) });

    const free = await checkout((await hold(0)).id);
    expect(free).toMatchObject({ free: true, orderReference: expect.stringMatching(/^CT-/) });
  });

  it("reports an order's status only with the order link key", async () => {
    const { orderReference } = await checkout((await hold()).id);
    const key = orderAccessKey(orderReference, SECRET);

    expect(await getGuestOrderStatus(db, orderReference, key)).toBe("pending");
    expect(await getGuestOrderStatus(db, orderReference, orderAccessKey("CT-OTHER234", SECRET))).toBeNull();
    expect(await getGuestOrderStatus(db, "CT-NOSUCH23", key)).toBeNull();

    await db.update(orders).set({ status: "paid", paidAt: now }).where(eq(orders.reference, orderReference));
    expect(await getGuestOrderStatus(db, orderReference, key)).toBe("paid");
  });

  it("finds the order a hold became, so a reopened embed shows the tickets", async () => {
    const reservation = await hold();
    expect(await getReservationOrder(db, reservation.id)).toBeNull();

    const { orderReference } = await checkout(reservation.id);
    expect(await getReservationOrder(db, reservation.id)).toEqual({ reference: orderReference, status: "pending" });
  });
});
