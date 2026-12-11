import { describe, expect, it } from "vitest";

import { availableOn } from "./settlement";

// Lagos is UTC+1 all year.
describe("availableOn", () => {
  it("is the next weekday on the Lagos calendar", () => {
    expect(availableOn(new Date("2027-03-01T10:00:00Z"))).toBe("2027-03-02"); // Monday → Tuesday
    expect(availableOn(new Date("2027-03-05T10:00:00Z"))).toBe("2027-03-08"); // Friday → Monday
    expect(availableOn(new Date("2027-03-06T10:00:00Z"))).toBe("2027-03-08"); // Saturday → Monday
    expect(availableOn(new Date("2027-03-07T10:00:00Z"))).toBe("2027-03-08"); // Sunday → Monday
  });

  it("uses the Lagos day, not the UTC one", () => {
    // 23:30 UTC on Thursday is 00:30 on Friday in Lagos.
    expect(availableOn(new Date("2027-03-04T23:30:00Z"))).toBe("2027-03-08");
  });

  it("counts more business days when settings ask for them", () => {
    expect(availableOn(new Date("2027-03-04T10:00:00Z"), 2)).toBe("2027-03-08"); // Thursday + 2 → Monday
  });
});
