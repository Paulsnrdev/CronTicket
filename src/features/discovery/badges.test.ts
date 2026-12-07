import { describe, expect, it } from "vitest";

import { summarizeEvent, tierStatus, type TierForSummary } from "./badges";

const now = new Date("2026-12-02T12:00:00Z");
const upcoming = { status: "published", endsAt: new Date("2026-12-20T22:00:00Z") };

const tier = (overrides: Partial<TierForSummary> = {}): TierForSummary => ({
  priceMinor: 1_000_000,
  quantity: 100,
  soldCount: 0,
  visibility: "public",
  salesStartAt: null,
  salesEndAt: null,
  ...overrides,
});

describe("summarizeEvent", () => {
  it("prices from the cheapest public tier and ignores hidden ones", () => {
    const summary = summarizeEvent(upcoming, [tier({ priceMinor: 500_000 }), tier({ priceMinor: 0, visibility: "hidden" })], now);
    expect(summary).toEqual({ priceFrom: 500_000, isFree: false, badges: [] });
  });

  it("marks an event free only when every public tier is free", () => {
    expect(summarizeEvent(upcoming, [tier({ priceMinor: 0 })], now).badges).toEqual(["free"]);
    expect(summarizeEvent(upcoming, [tier({ priceMinor: 0 }), tier()], now).isFree).toBe(false);
  });

  it("shows sold out when all listed stock is gone", () => {
    expect(summarizeEvent(upcoming, [tier({ soldCount: 100 })], now).badges).toEqual(["sold-out"]);
  });

  it("shows selling fast from 80% sold", () => {
    expect(summarizeEvent(upcoming, [tier({ soldCount: 79 })], now).badges).toEqual([]);
    expect(summarizeEvent(upcoming, [tier({ soldCount: 80 })], now).badges).toEqual(["selling-fast"]);
  });

  it("shows coming soon when no public tier is on sale yet", () => {
    const later = new Date("2026-12-10T09:00:00Z");
    expect(summarizeEvent(upcoming, [tier({ salesStartAt: later })], now).badges).toEqual(["coming-soon"]);
  });

  it("shows presale while a presale tier's window is open", () => {
    const tiers = [tier(), tier({ visibility: "presale", salesEndAt: new Date("2026-12-05T00:00:00Z") })];
    expect(summarizeEvent(upcoming, tiers, now).badges).toEqual(["presale"]);
    expect(summarizeEvent(upcoming, tiers, new Date("2026-12-06T00:00:00Z")).badges).toEqual([]);
  });

  it("shows only cancelled or ended for events that won't go ahead", () => {
    expect(summarizeEvent({ ...upcoming, status: "cancelled" }, [tier({ soldCount: 100 })], now).badges).toEqual([
      "cancelled",
    ]);
    expect(summarizeEvent({ ...upcoming, endsAt: now }, [tier()], now).badges).toEqual(["ended"]);
  });
});

describe("tierStatus", () => {
  it("reports what a buyer can do with each tier", () => {
    expect(tierStatus(tier(), now)).toBe("on-sale");
    expect(tierStatus(tier({ soldCount: 90 }), now)).toBe("few-left");
    expect(tierStatus(tier({ soldCount: 100 }), now)).toBe("sold-out");
    expect(tierStatus(tier({ salesStartAt: new Date("2026-12-03T00:00:00Z") }), now)).toBe("not-started");
    expect(tierStatus(tier({ salesEndAt: now }), now)).toBe("ended");
  });

  it("calls the last ticket of a small tier few left", () => {
    expect(tierStatus(tier({ quantity: 5, soldCount: 4 }), now)).toBe("few-left");
    expect(tierStatus(tier({ quantity: 5, soldCount: 3 }), now)).toBe("on-sale");
  });
});
