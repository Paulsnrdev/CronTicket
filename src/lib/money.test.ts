import { describe, expect, it } from "vitest";

import { formatMoney, nairaToKobo } from "./money";

describe("formatMoney", () => {
  it("formats kobo as naira, dropping .00 on whole amounts", () => {
    expect(formatMoney(1_000_000)).toBe("₦10,000");
    expect(formatMoney(1_050)).toBe("₦10.50");
    expect(formatMoney(0)).toBe("₦0");
  });

  it("converts naira to kobo without float drift", () => {
    expect(nairaToKobo(19.99)).toBe(1_999);
  });
});
