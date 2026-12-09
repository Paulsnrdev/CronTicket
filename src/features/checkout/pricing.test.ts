import { describe, expect, it } from "vitest";

import { applyPromo, DEFAULT_PAYSTACK_FEE as FEE, grossUp, paystackFee, priceOrder, type PromoRule } from "./pricing";

const promo = (overrides: Partial<PromoRule> = {}): PromoRule => ({
  type: "percent",
  value: 10,
  tierIds: null,
  minQuantity: 1,
  maxUses: null,
  usedCount: 0,
  startsAt: null,
  endsAt: null,
  isActive: true,
  ...overrides,
});

const now = new Date("2027-01-10T12:00:00Z");
const regular = { tierId: "regular", unitPriceMinor: 1_000_000, quantity: 2 };
const vip = { tierId: "vip", unitPriceMinor: 5_000_000, quantity: 1 };

describe("paystackFee", () => {
  it("waives the flat fee under ₦2,500", () => {
    expect(paystackFee(100_000, FEE)).toBe(1_500);
    expect(paystackFee(249_999, FEE)).toBe(3_750);
  });

  it("adds the flat fee from ₦2,500", () => {
    expect(paystackFee(250_000, FEE)).toBe(13_750);
  });

  it("caps the fee at ₦2,000", () => {
    expect(paystackFee(20_000_000, FEE)).toBe(200_000);
  });
});

describe("grossUp", () => {
  // Every net amount, including both sides of the ₦2,500 jump and the cap, gets the smallest
  // charge that still leaves the full net after Paystack's fee.
  const nets = [1, 99, 100_000, 236_000, 238_000, 240_000, 246_000, 250_000, 1_050_000, 13_000_000, 13_150_000, 50_000_000];
  for (let net = 1; net < 30_000_000; net += 99_991) nets.push(net);

  it("leaves at least the net, and one kobo less would not", () => {
    for (const net of nets) {
      const total = grossUp(net, FEE);
      expect(total - paystackFee(total, FEE), `net ${net}`).toBeGreaterThanOrEqual(net);
      expect(total - 1 - paystackFee(total - 1, FEE), `net ${net}`).toBeLessThan(net);
    }
  });
});

describe("priceOrder", () => {
  // 5% + ₦100 per paid unit.
  const fees = { commissionBps: 500, commissionFlatMinor: 10_000, schedule: FEE };

  it("passes the commission and the processing fee on to the buyer", () => {
    const price = priceOrder({ lines: [{ ...regular, quantity: 1 }], discountMinor: 0, feeBearer: "buyer", ...fees });

    // ₦10,000 ticket + ₦600 service fee, grossed up for Paystack's 1.5% + ₦100.
    expect(price).toEqual({
      subtotalMinor: 1_000_000,
      discountMinor: 0,
      commissionMinor: 60_000,
      serviceFeeMinor: 60_000,
      processingFeeMinor: 26_295,
      buyerFeeMinor: 86_295,
      totalMinor: 1_086_295,
      organizerMinor: 1_000_000,
    });
    expect(price.totalMinor - paystackFee(price.totalMinor, FEE)).toBe(1_060_000);
  });

  it("takes an absorbed commission from the organizer; the buyer pays only processing", () => {
    const price = priceOrder({ lines: [{ ...regular, quantity: 1 }], discountMinor: 0, feeBearer: "organizer", ...fees });

    expect(price).toEqual({
      subtotalMinor: 1_000_000,
      discountMinor: 0,
      commissionMinor: 60_000,
      serviceFeeMinor: 0,
      processingFeeMinor: 25_381,
      buyerFeeMinor: 25_381,
      totalMinor: 1_025_381,
      organizerMinor: 940_000,
    });
    // After Paystack, what's left splits exactly into the organizer's share and the commission.
    expect(price.totalMinor - paystackFee(price.totalMinor, FEE)).toBe(price.organizerMinor + price.commissionMinor);
  });

  it("charges the flat part per paid unit, not for free ones", () => {
    const lines = [regular, vip, { tierId: "free", unitPriceMinor: 0, quantity: 3 }];
    const price = priceOrder({ lines, discountMinor: 0, feeBearer: "buyer", ...fees });

    // 5% of ₦70,000 plus ₦100 × 3 paid units.
    expect(price.commissionMinor).toBe(380_000);
  });

  it("charges commission on the discounted amount", () => {
    const price = priceOrder({ lines: [regular], discountMinor: 200_000, feeBearer: "buyer", ...fees });

    expect(price.commissionMinor).toBe(110_000);
    expect(price.totalMinor).toBe(price.subtotalMinor - price.discountMinor + price.buyerFeeMinor);
  });

  it("never takes more than the organizer's share when they absorb it", () => {
    const price = priceOrder({ lines: [{ tierId: "cheap", unitPriceMinor: 10_000, quantity: 1 }], discountMinor: 0, feeBearer: "organizer", ...fees });

    expect(price).toMatchObject({ commissionMinor: 10_000, organizerMinor: 0, serviceFeeMinor: 0 });
    expect(price.totalMinor - paystackFee(price.totalMinor, FEE)).toBeGreaterThanOrEqual(10_000);
  });

  it("charges nothing for free tickets or a 100% discount", () => {
    const free = priceOrder({ lines: [{ tierId: "free", unitPriceMinor: 0, quantity: 3 }], discountMinor: 0, feeBearer: "buyer", ...fees });
    const discounted = priceOrder({ lines: [regular], discountMinor: 2_000_000, feeBearer: "organizer", ...fees });

    expect(free).toMatchObject({ totalMinor: 0, commissionMinor: 0, organizerMinor: 0 });
    expect(discounted).toMatchObject({ buyerFeeMinor: 0, totalMinor: 0, commissionMinor: 0 });
  });
});

describe("applyPromo", () => {
  it("takes a percentage off eligible tiers only", () => {
    expect(applyPromo(promo({ tierIds: ["vip"] }), [regular, vip], now)).toEqual({ ok: true, discountMinor: 500_000 });
  });

  it("caps a fixed discount at the eligible amount", () => {
    expect(applyPromo(promo({ type: "fixed", value: 9_000_000 }), [regular], now)).toEqual({
      ok: true,
      discountMinor: 2_000_000,
    });
  });

  it("enforces the group minimum on eligible tickets", () => {
    expect(applyPromo(promo({ minQuantity: 3 }), [regular], now)).toMatchObject({ ok: false });
    expect(applyPromo(promo({ minQuantity: 3 }), [regular, vip], now)).toMatchObject({ ok: true });
  });

  it.each([
    ["inactive", promo({ isActive: false })],
    ["not started", promo({ startsAt: new Date("2027-02-01T00:00:00Z") })],
    ["ended", promo({ endsAt: now })],
    ["used up", promo({ maxUses: 5, usedCount: 5 })],
    ["for other tiers", promo({ tierIds: ["backstage"] })],
  ])("rejects a code that is %s", (_, rule) => {
    expect(applyPromo(rule, [regular], now)).toMatchObject({ ok: false });
  });
});
