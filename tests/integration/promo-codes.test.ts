import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { events, orders, promoCodes } from "@/db/schema";
import { listEventPromoCodes, toPromoInput } from "@/features/promo-codes/queries";
import { promoSchema, type PromoInput } from "@/features/promo-codes/schemas";
import { createPromoCode, setPromoCodeActive, updatePromoCode } from "@/features/promo-codes/service";

import { createEvent, createOrganizer, createTicket, createTier } from "../helpers/factories";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;

beforeAll(async () => {
  ({ db } = await createTestDb());
});

const raw = (overrides: Partial<PromoInput> = {}): PromoInput => ({
  code: "earlybird",
  type: "percent",
  value: "10",
  tierIds: [],
  minQuantity: "1",
  maxUses: "",
  startsDate: "",
  startsTime: "",
  endsDate: "",
  endsTime: "",
  ...overrides,
});
const input = (overrides: Partial<PromoInput> = {}) => promoSchema.parse(raw(overrides));

const errorOf = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: { code?: string; fields?: Record<string, string[]> }) => ({ code: error.code, fields: Object.keys(error.fields ?? {}) }),
  );

const promoOf = async (eventId: string) => (await db.select().from(promoCodes).where(eq(promoCodes.eventId, eventId)))[0];

describe("the promo code form", () => {
  const problems = (overrides: Partial<PromoInput>) => promoSchema.safeParse(raw(overrides)).error?.issues.map((issue) => issue.path[0]) ?? [];

  it("reads the value as a percent or as naira, and the code in capitals", () => {
    expect(input()).toMatchObject({ code: "EARLYBIRD", value: 10, maxUses: null });
    expect(input({ type: "fixed", value: "2500.50", maxUses: "100" })).toMatchObject({ value: 250_050, maxUses: 100 });
    expect(problems({ value: "101" })).toEqual(["value"]);
    expect(problems({ value: "12.5" })).toEqual(["value"]);
    expect(problems({ type: "fixed", value: "0" })).toEqual(["value"]);
    expect(problems({ code: "AB" })).toEqual(["code"]);
    expect(problems({ endsDate: "2027-03-01" })).toEqual(["endsTime"]);
  });
});

describe("adding a promo code", () => {
  it("stores it for the organizer's event, limited to its own ticket types", async () => {
    const { event, organizer } = await createEvent(db);
    const vip = await createTier(db, event.id);
    await createPromoCode(db, organizer.id, event.id, input({ tierIds: [vip.id], minQuantity: "4", startsDate: "2027-01-01", startsTime: "09:00" }));
    expect(await promoOf(event.id)).toMatchObject({
      code: "EARLYBIRD",
      type: "percent",
      value: 10,
      tierIds: [vip.id],
      minQuantity: 4,
      startsAt: new Date("2027-01-01T08:00:00Z"),
      endsAt: null,
      isActive: true,
    });
    // The edit form shows what was entered.
    expect(toPromoInput(await promoOf(event.id), event.timezone)).toMatchObject({ value: "10", startsDate: "2027-01-01", startsTime: "09:00" });

    expect(await errorOf(createPromoCode(db, organizer.id, event.id, input({ code: "EarlyBird" })))).toEqual({ code: "VALIDATION_ERROR", fields: ["code"] });

    const elsewhere = await createEvent(db);
    const theirTier = await createTier(db, elsewhere.event.id);
    expect(await errorOf(createPromoCode(db, organizer.id, event.id, input({ code: "OTHER", tierIds: [theirTier.id] })))).toEqual({
      code: "VALIDATION_ERROR",
      fields: ["tierIds"],
    });
    expect(await errorOf(createPromoCode(db, organizer.id, event.id, input({ code: "BACKWARDS", startsDate: "2027-02-01", startsTime: "09:00", endsDate: "2027-01-01", endsTime: "09:00" })))).toEqual({
      code: "VALIDATION_ERROR",
      fields: ["endsTime"],
    });
  });

  it("refuses someone else's event and a cancelled one", async () => {
    const { event, organizer } = await createEvent(db);
    const other = await createOrganizer(db);
    expect((await errorOf(createPromoCode(db, other.id, event.id, input())))?.code).toBe("NOT_FOUND");

    await db.update(events).set({ status: "cancelled" }).where(eq(events.id, event.id));
    expect((await errorOf(createPromoCode(db, organizer.id, event.id, input())))?.code).toBe("CONFLICT");
  });
});

describe("changing a promo code", () => {
  it("can be renamed until buyers use it, and its limit can't drop below the uses", async () => {
    const { event, organizer } = await createEvent(db);
    await createPromoCode(db, organizer.id, event.id, input());
    const promo = await promoOf(event.id);

    await updatePromoCode(db, organizer.id, promo.id, input({ code: "EARLY10", type: "fixed", value: "2000" }));
    expect(await promoOf(event.id)).toMatchObject({ code: "EARLY10", type: "fixed", value: 200_000 });

    await db.update(promoCodes).set({ usedCount: 5 }).where(eq(promoCodes.id, promo.id));
    expect(await errorOf(updatePromoCode(db, organizer.id, promo.id, input({ code: "EARLY20" })))).toEqual({ code: "VALIDATION_ERROR", fields: ["code"] });
    expect(await errorOf(updatePromoCode(db, organizer.id, promo.id, input({ code: "EARLY10", maxUses: "4" })))).toEqual({
      code: "VALIDATION_ERROR",
      fields: ["maxUses"],
    });
    await updatePromoCode(db, organizer.id, promo.id, input({ code: "EARLY10", maxUses: "5", value: "15" }));
    expect(await promoOf(event.id)).toMatchObject({ code: "EARLY10", maxUses: 5, value: 15 });

    const other = await createOrganizer(db);
    expect((await errorOf(updatePromoCode(db, other.id, promo.id, input())))?.code).toBe("NOT_FOUND");
  });

  it("switches off and on for its own organizer only", async () => {
    const { event, organizer } = await createEvent(db);
    await createPromoCode(db, organizer.id, event.id, input());
    const promo = await promoOf(event.id);

    const other = await createOrganizer(db);
    expect((await errorOf(setPromoCodeActive(db, other.id, promo.id, false)))?.code).toBe("NOT_FOUND");
    await setPromoCodeActive(db, organizer.id, promo.id, false);
    expect((await promoOf(event.id)).isActive).toBe(false);
    await setPromoCodeActive(db, organizer.id, promo.id, true);
    expect((await promoOf(event.id)).isActive).toBe(true);
  });
});

describe("the promo code list", () => {
  it("totals the discount on paid orders only, for the organizer's own event", async () => {
    const { event, organizer, order } = await createTicket(db);
    await createPromoCode(db, organizer.id, event.id, input());
    const promo = await promoOf(event.id);
    await db
      .update(orders)
      .set({ promoCodeId: promo.id, discountMinor: 100_000, totalMinor: order.totalMinor - 100_000 })
      .where(eq(orders.id, order.id));

    const [listed] = await listEventPromoCodes(db, organizer.id, event.id);
    expect(listed).toMatchObject({ code: "EARLYBIRD", paidOrders: 1, discountMinor: 100_000 });

    await db.update(orders).set({ status: "pending" }).where(eq(orders.id, order.id));
    expect((await listEventPromoCodes(db, organizer.id, event.id))[0]).toMatchObject({ paidOrders: 0, discountMinor: 0 });

    const other = await createOrganizer(db);
    expect(await listEventPromoCodes(db, other.id, event.id)).toEqual([]);
  });
});
