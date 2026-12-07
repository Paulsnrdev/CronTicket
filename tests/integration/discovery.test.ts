import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { events } from "@/db/schema";
import { seed } from "@/db/seed";
import {
  eventsInCity,
  featuredOrganizers,
  freeEvents,
  getOrganizerPage,
  getPublicEvent,
  prefixQuery,
  searchEvents,
} from "@/features/discovery/data";
import { parseFilters } from "@/features/discovery/filters";

import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
// Tuesday 1 December 2026, 10:00 in Lagos.
const now = new Date("2026-12-01T09:00:00Z");

beforeAll(async () => {
  ({ db } = await createTestDb());
  await seed(db, now);
});

const search = async (params: Record<string, string>) => {
  const result = await searchEvents(db, parseFilters(params), now);
  return { ...result, slugs: result.events.map((e) => e.slug) };
};

describe("searchEvents", () => {
  it("lists upcoming published events only, soonest first", async () => {
    const { slugs, total } = await search({});
    expect(total).toBe(16);
    expect(slugs[0]).toBe("lagos-startup-pitch-night");
    expect(slugs).not.toContain("lagos-book-fair"); // past
    expect(slugs).not.toContain("benin-gospel-night"); // cancelled
  });

  it("pages through results", async () => {
    const { slugs, total } = await search({ page: "2" });
    expect(total).toBe(16);
    expect(slugs).toHaveLength(4);
  });

  it("matches partly typed words and ranks title matches first", async () => {
    expect((await search({ q: "afrob" })).slugs[0]).toBe("afrobeats-under-the-stars-lagos");
    expect((await search({ q: "jazz brunch" })).slugs).toEqual(["lagos-jazz-brunch"]);
  });

  it("finds titles despite a typo", async () => {
    expect((await search({ q: "afrobeets" })).slugs).toContain("afrobeats-under-the-stars-lagos");
  });

  it("ignores search text with nothing searchable in it", async () => {
    expect((await search({ q: "!!!" })).total).toBe(16);
  });

  it("filters by city regardless of case, and by state", async () => {
    const lagos = await search({ city: "lagos" });
    expect(lagos.events.every((e) => e.city === "Lagos")).toBe(true);
    expect(lagos.total).toBe(6);
    expect((await search({ state: "FCT" })).slugs.sort()).toEqual([
      "abuja-comedy-night",
      "abuja-contemporary-art-exhibition",
      "abuja-tech-summit",
    ]);
  });

  it("filters by category and format", async () => {
    expect((await search({ category: "festivals" })).slugs.sort()).toEqual([
      "garden-city-food-festival",
      "northern-heritage-fair-kano",
    ]);
    expect((await search({ format: "online" })).slugs.sort()).toEqual([
      "data-science-bootcamp-online",
      "product-design-masterclass-online",
    ]);
  });

  it("filters free events, and events with a ticket in a price range", async () => {
    expect((await search({ price: "free" })).slugs.sort()).toEqual([
      "abuja-contemporary-art-exhibition",
      "coal-city-founders-meetup",
      "lagos-startup-pitch-night",
      "sunday-praise-concert-ibadan",
    ]);
    expect((await search({ minPrice: "30000", maxPrice: "60000" })).slugs.sort()).toEqual([
      "abuja-comedy-night",
      "afrobeats-under-the-stars-lagos",
      "data-science-bootcamp-online",
      "detty-december-beach-party",
    ]);
  });

  it("filters by a specific day in Lagos time", async () => {
    // Laugh Out Loud Ibadan is seeded 14 days out, at 7pm Lagos time.
    expect((await search({ date: "2026-12-15" })).slugs).toEqual(["laugh-out-loud-ibadan"]);
  });

  it("combines filters", async () => {
    expect((await search({ city: "Lagos", category: "nightlife-parties", price: "paid" })).slugs).toEqual([
      "detty-december-beach-party",
      "owambe-fest-lagos",
    ]);
  });
});

describe("home page lists", () => {
  it("shows free events and events in a city", async () => {
    expect((await freeEvents(db, now)).every((e) => e.isFree)).toBe(true);
    expect((await eventsInCity(db, "Ibadan", now)).map((e) => e.slug)).toEqual([
      "laugh-out-loud-ibadan",
      "sunday-praise-concert-ibadan",
    ]);
  });

  it("features verified organizers with upcoming events, busiest first", async () => {
    const organizers = await featuredOrganizers(db, now);
    expect(organizers.map((o) => o.slug)).toEqual(["naija-nights-live", "lagos-tech-collective"]);
    expect(organizers[0].upcomingCount).toBeGreaterThan(organizers[1].upcomingCount);
  });
});

describe("getPublicEvent", () => {
  it("returns a published event with its tiers and badges", async () => {
    const event = await getPublicEvent(db, "detty-december-beach-party", now);
    expect(event?.badges).toEqual(["selling-fast"]);
    expect(event?.priceFrom).toBe(500_000);
    expect(event?.tiers.map((t) => t.name)).toEqual(["Early Bird", "Regular", "VIP"]);
  });

  it("marks sold-out and not-yet-on-sale events", async () => {
    expect((await getPublicEvent(db, "abuja-comedy-night", now))?.badges).toEqual(["sold-out"]);
    expect((await getPublicEvent(db, "owambe-fest-lagos", now))?.badges).toEqual(["coming-soon"]);
  });

  it("still shows a cancelled event, marked as cancelled", async () => {
    expect((await getPublicEvent(db, "benin-gospel-night", now))?.badges).toEqual(["cancelled"]);
  });

  it("hides drafts and unknown slugs", async () => {
    await db.update(events).set({ status: "draft" }).where(eq(events.slug, "lagos-jazz-brunch"));
    expect(await getPublicEvent(db, "lagos-jazz-brunch", now)).toBeNull();
    expect(await getPublicEvent(db, "no-such-event", now)).toBeNull();
    await db.update(events).set({ status: "published" }).where(eq(events.slug, "lagos-jazz-brunch"));
  });
});

describe("getOrganizerPage", () => {
  it("splits an organizer's events into upcoming and past", async () => {
    const page = await getOrganizerPage(db, "abuja-arts-house", now);
    expect(page?.organizer.verified).toBe(false);
    expect(page?.upcoming.map((e) => e.slug).sort()).toEqual([
      "abuja-contemporary-art-exhibition",
      "northern-heritage-fair-kano",
    ]);
    expect(page?.past.map((e) => e.slug)).toEqual(["lagos-book-fair"]);
  });

  it("returns null for an unknown organizer", async () => {
    expect(await getOrganizerPage(db, "nobody", now)).toBeNull();
  });
});

describe("prefixQuery", () => {
  it("keeps only words, each as a prefix", () => {
    expect(prefixQuery("Afro-beats & 'jazz'")).toBe("afro:* & beats:* & jazz:*");
    expect(prefixQuery("!!!")).toBeNull();
  });
});
