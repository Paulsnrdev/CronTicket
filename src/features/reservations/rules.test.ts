import { describe, expect, it } from "vitest";

import { hashPresaleCode, presaleCodeMatches } from "./presale";
import { selectionError, type SelectableTier } from "./rules";

const now = new Date("2027-01-10T12:00:00Z");
const event = { status: "published", endsAt: new Date("2027-02-01T00:00:00Z") };

const tier = (overrides: Partial<SelectableTier> = {}): SelectableTier => ({
  id: "regular",
  name: "Regular",
  visibility: "public",
  quantity: 100,
  soldCount: 0,
  minPerOrder: 1,
  maxPerOrder: 10,
  salesStartAt: null,
  salesEndAt: null,
  ...overrides,
});

const pick = (quantity: number, tierId = "regular") => [{ tierId, quantity }];

describe("selectionError", () => {
  it("accepts a valid selection", () => {
    expect(selectionError(event, [tier()], pick(2), now)).toBeNull();
  });

  it.each([
    ["the event isn't published", { ...event, status: "draft" }, [tier()], pick(1), /aren't on sale/],
    ["the event has ended", { ...event, endsAt: now }, [tier()], pick(1), /has ended/],
    ["the tier belongs to another event", event, [tier()], pick(1, "other"), /isn't available/],
    ["the tier is hidden", event, [tier({ visibility: "hidden" })], pick(1), /isn't available/],
    ["sales haven't started", event, [tier({ salesStartAt: new Date("2027-01-11T00:00:00Z") })], pick(1), /aren't on sale yet/],
    ["sales have closed", event, [tier({ salesEndAt: now })], pick(1), /have closed/],
    ["the quantity is over the maximum", event, [tier()], pick(11), /up to 10/],
    ["the quantity is under the minimum", event, [tier({ minPerOrder: 2 })], pick(1), /between 2 and 10/],
    ["the tier is sold out", event, [tier({ quantity: 5, soldCount: 4 })], pick(2), /sold out/],
  ])("rejects it when %s", (_, ev, tiers, items, message) => {
    expect(selectionError(ev, tiers, items, now)).toMatch(message);
  });
});

describe("presale codes", () => {
  it("match regardless of case and surrounding spaces", async () => {
    const hash = await hashPresaleCode("EarlyBird");

    expect(await presaleCodeMatches(" earlybird ", hash)).toBe(true);
    expect(await presaleCodeMatches("EARLYBIRDS", hash)).toBe(false);
  });

  it("never match a malformed hash", async () => {
    expect(await presaleCodeMatches("EARLYBIRD", "plain-text")).toBe(false);
  });
});
