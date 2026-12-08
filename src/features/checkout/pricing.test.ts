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
  it("adds a buyer fee covering 5% commission and Paystack's fee", () => {
    const price = priceOrder({ lines: [{ ...regular, quantity: 1 }], discountMinor: 0, commissionBps: 500, schedule: FEE });

    // ₦10,000 ticket + ₦500 commission, grossed up for 1.5% + ₦100.
    expect(price).toEqual({
      subtotalMinor: 1_000_000,
      discountMinor: 0,
      commissionMinor: 50_000,
      buyerFeeMinor: 76_143,
      totalMinor: 1_076_143,
    });
    expect(price.totalMinor - paystackFee(price.totalMinor, FEE)).toBe(1_050_000);
  });

  it("charges commission on the discounted amount", () => {
    const price = priceOrder({ lines: [regular], discountMinor: 200_000, commissionBps: 500, schedule: FEE });

    expect(price.commissionMinor).toBe(90_000);
    expect(price.totalMinor).toBe(price.subtotalMinor - price.discountMinor + price.buyerFeeMinor);
  });

  it("charges nothing for free tickets or a 100% discount", () => {
    const free = priceOrder({ lines: [{ tierId: "free", unitPriceMinor: 0, quantity: 3 }], discountMinor: 0, commissionBps: 500, schedule: FEE });
    const discounted = priceOrder({ lines: [regular], discountMinor: 2_000_000, commissionBps: 500, schedule: FEE });

    expect(free.totalMinor).toBe(0);
    expect(discounted).toMatchObject({ buyerFeeMinor: 0, totalMinor: 0 });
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
