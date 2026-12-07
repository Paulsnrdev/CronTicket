import { describe, expect, it } from "vitest";

import { dateRange, eventsHref, parseFilters, priceRangeKobo } from "./filters";

describe("parseFilters", () => {
  it("keeps valid values and trims text", () => {
    expect(
      parseFilters({ q: "  afrobeats ", city: "Lagos", category: "concerts-music", when: "weekend", page: "2" }),
    ).toEqual({ q: "afrobeats", city: "Lagos", category: "concerts-music", when: "weekend", page: 2 });
  });

  it("drops malformed values instead of failing", () => {
    expect(
      parseFilters({ when: "someday", date: "14/03/2027", minPrice: "-5", format: "hybrid", page: "999", category: "<x>" }),
    ).toEqual({ page: 1 });
  });

  it("takes the first of repeated parameters", () => {
    expect(parseFilters({ city: ["Abuja", "Lagos"] }).city).toBe("Abuja");
  });

  it("converts naira prices to kobo", () => {
    expect(priceRangeKobo(parseFilters({ minPrice: "5000", maxPrice: "20000" }))).toEqual({
      min: 500_000,
      max: 2_000_000,
    });
  });
});

describe("eventsHref", () => {
  it("omits unset filters and the first page", () => {
    expect(eventsHref({ city: "Port Harcourt", q: undefined, page: 1 })).toBe("/events?city=Port+Harcourt");
    expect(eventsHref({})).toBe("/events");
  });
});

describe("dateRange (Lagos time)", () => {
  // Wednesday 2 December 2026, 23:30 in Lagos (22:30 UTC).
  const now = new Date("2026-12-02T22:30:00Z");

  it("uses the Lagos calendar day, not the UTC one", () => {
    expect(dateRange({ when: "today" }, now)).toEqual({
      start: new Date("2026-12-01T23:00:00Z"),
      end: new Date("2026-12-02T23:00:00Z"),
    });
  });

  it("selects Saturday and Sunday for the weekend", () => {
    expect(dateRange({ when: "weekend" }, now)).toEqual({
      start: new Date("2026-12-04T23:00:00Z"),
      end: new Date("2026-12-06T23:00:00Z"),
    });
  });

  it("starts the weekend today when it is already Sunday", () => {
    const sunday = new Date("2026-12-06T10:00:00Z");
    expect(dateRange({ when: "weekend" }, sunday)).toEqual({
      start: new Date("2026-12-05T23:00:00Z"),
      end: new Date("2026-12-06T23:00:00Z"),
    });
  });

  it("runs this month to the first of next month", () => {
    expect(dateRange({ when: "month" }, now)?.end).toEqual(new Date("2026-12-31T23:00:00Z"));
  });

  it("prefers a specific date over a preset", () => {
    expect(dateRange({ when: "today", date: "2027-03-14" }, now)).toEqual({
      start: new Date("2027-03-13T23:00:00Z"),
      end: new Date("2027-03-14T23:00:00Z"),
    });
  });

  it("returns null when no date filter is set", () => {
    expect(dateRange({}, now)).toBeNull();
  });
});
