import { describe, expect, it } from "vitest";

import { readReserveForm } from "./schemas";

const EVENT = "6f1d3c0e-8a51-4c3e-9a4f-2b7d5e9c1a10";
const TIER_A = "0b8e2f4a-6c1d-4e7f-8a9b-1c2d3e4f5a6b";
const TIER_B = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";

function form(fields: Record<string, string>) {
  const data = new FormData();
  data.set("eventId", EVENT);
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

describe("readReserveForm", () => {
  it("keeps positive quantities and drops tiers left at 0", () => {
    const parsed = readReserveForm(form({ [`qty:${TIER_A}`]: "2", [`qty:${TIER_B}`]: "0" }));
    expect(parsed.success && parsed.data.items).toEqual([{ tierId: TIER_A, quantity: 2 }]);
  });

  it("never lets a negative quantity through", () => {
    const parsed = readReserveForm(form({ [`qty:${TIER_A}`]: "-3", [`qty:${TIER_B}`]: "1" }));
    expect(parsed.success && parsed.data.items).toEqual([{ tierId: TIER_B, quantity: 1 }]);
  });

  it("rejects a form with only negative or junk quantities", () => {
    const parsed = readReserveForm(form({ [`qty:${TIER_A}`]: "-1", [`qty:${TIER_B}`]: "abc" }));
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0].message).toBe("Choose at least one ticket.");
  });

  it("rejects fractions and amounts over the limit", () => {
    expect(readReserveForm(form({ [`qty:${TIER_A}`]: "1.5" })).success).toBe(false);
    expect(readReserveForm(form({ [`qty:${TIER_A}`]: "51" })).success).toBe(false);
  });
});
