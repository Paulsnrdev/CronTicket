import { describe, expect, it } from "vitest";

import { utcToZonedInputs, zonedTimeToUtc } from "./dates";

describe("zonedTimeToUtc", () => {
  it("reads a time on the event's own clock", () => {
    expect(zonedTimeToUtc("2027-03-14", "19:00", "Africa/Lagos").toISOString()).toBe("2027-03-14T18:00:00.000Z");
    expect(zonedTimeToUtc("2027-03-14", "19:00", "Africa/Accra").toISOString()).toBe("2027-03-14T19:00:00.000Z");
    expect(zonedTimeToUtc("2027-03-14", "00:30", "Africa/Nairobi").toISOString()).toBe("2027-03-13T21:30:00.000Z");
  });

  it("follows daylight saving where there is one", () => {
    expect(zonedTimeToUtc("2027-01-10", "20:00", "Europe/London").toISOString()).toBe("2027-01-10T20:00:00.000Z");
    expect(zonedTimeToUtc("2027-07-10", "20:00", "Europe/London").toISOString()).toBe("2027-07-10T19:00:00.000Z");
  });

  it("round-trips through the form inputs", () => {
    const moment = new Date("2027-12-31T23:30:00Z");
    expect(utcToZonedInputs(moment, "Africa/Lagos")).toEqual({ date: "2028-01-01", time: "00:30" });
    expect(zonedTimeToUtc("2028-01-01", "00:30", "Africa/Lagos")).toEqual(moment);
  });
});
