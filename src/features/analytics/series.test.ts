import { describe, expect, it } from "vitest";

import { conversionRate, daysBetween, niceTicks, rangeStart } from "./series";

describe("analytics series", () => {
  it("lists calendar days across a month end", () => {
    expect(daysBetween("2027-02-27", "2027-03-02")).toEqual(["2027-02-27", "2027-02-28", "2027-03-01", "2027-03-02"]);
    expect(daysBetween("2027-03-02", "2027-03-01")).toEqual([]);
  });

  it("starts a range so it ends on the given day", () => {
    expect(rangeStart("7", "2027-03-07", null)).toBe("2027-03-01");
    expect(rangeStart("all", "2027-03-07", "2027-01-15")).toBe("2027-01-15");
    expect(rangeStart("all", "2027-03-07", null)).toBe("2027-03-07");
  });

  it("picks round ticks that cover the largest value", () => {
    expect(niceTicks(0)).toEqual([0]);
    expect(niceTicks(7)).toEqual([0, 2, 4, 6, 8]);
    expect(niceTicks(4_200_000)).toEqual([0, 2_000_000, 4_000_000, 6_000_000]);
    expect(niceTicks(100)).toEqual([0, 50, 100]);
  });

  it("gives conversion as a percentage, or nothing without views", () => {
    expect(conversionRate(3, 120)).toBe(2.5);
    expect(conversionRate(3, 0)).toBeNull();
  });
});
