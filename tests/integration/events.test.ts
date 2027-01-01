import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { auditLogs, categories, events, ticketTiers } from "@/db/schema";
import { getEventPreview } from "@/features/discovery/data";
import { getOrganizerEvent, listOrganizerEvents, listSeriesEvents, toDetailsInput } from "@/features/events/queries";
import { eventDetailsSchema, type EventDetailsInput } from "@/features/events/schemas";
import {
  copyEventWeekly,
  createEventDraft,
  deleteEventDraft,
  submitEventForReview,
  updateEventDetails,
  withdrawEventFromReview,
} from "@/features/events/service";

import { createOrganizer } from "../helpers/factories";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
let categoryId: string;
const now = new Date("2026-12-10T12:00:00Z");

beforeAll(async () => {
  ({ db } = await createTestDb());
  const [category] = await db.insert(categories).values({ slug: `music-${randomUUID().slice(0, 6)}`, name: "Concerts and Music" }).returning();
  categoryId = category.id;
});

const input = (overrides: Partial<EventDetailsInput> = {}): EventDetailsInput => ({
  title: "Lagos Jazz Evening",
  categoryId,
  summary: "Live jazz by the lagoon with three bands and a late set.",
  description: "Doors open at 6pm. Three bands, food stalls and a late set from a surprise guest. Seating is first come.",
  startDate: "2027-02-20",
  startTime: "19:00",
  endDate: "2027-02-20",
  endTime: "23:30",
  timezone: "Africa/Lagos",
  format: "physical",
  venueName: "Muri Okunola Park",
  address: "Muri Okunola Street, Victoria Island",
  city: "Lagos",
  state: "Lagos",
  mapLink: "https://www.google.com/maps/@6.4302,3.4248,17z",
  onlineUrl: "",
  feeBearer: "organizer",
  refundPolicy: "until_7_days",
  minAge: "18",
  ...overrides,
});

const parse = (overrides: Partial<EventDetailsInput> = {}) => eventDetailsSchema.parse(input(overrides));

const errorCode = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: { code?: string }) => error.code,
  );

describe("creating a draft", () => {
  it("stores the wizard's answers, with times read on the event's own clock", async () => {
    const organizer = await createOrganizer(db);
    const { id } = await createEventDraft(db, organizer.id, parse(), now);

    const event = await getOrganizerEvent(db, organizer.id, id);
    expect(event).toMatchObject({
      status: "draft",
      slug: "lagos-jazz-evening",
      startsAt: new Date("2027-02-20T18:00:00Z"),
      endsAt: new Date("2027-02-20T22:30:00Z"),
      latitude: 6.4302,
      longitude: 3.4248,
      feeBearer: "organizer",
      refundPolicy: "until_7_days",
      minAge: 18,
      onlineUrl: null,
    });
    // Editing shows what was entered.
    expect(toDetailsInput(event!)).toMatchObject({ startDate: "2027-02-20", startTime: "19:00", endTime: "23:30", minAge: "18" });

    // A second event with the same name gets its own link.
    const second = await createEventDraft(db, organizer.id, parse(), now);
    expect((await getOrganizerEvent(db, organizer.id, second.id))?.slug).toMatch(/^lagos-jazz-evening-[a-z0-9]{1,4}$/);
  });

  it("keeps no venue for an online event", async () => {
    const organizer = await createOrganizer(db);
    const { id } = await createEventDraft(db, organizer.id, parse({ format: "online", onlineUrl: "https://zoom.us/j/123456" }), now);
    expect(await getOrganizerEvent(db, organizer.id, id)).toMatchObject({
      format: "online",
      onlineUrl: "https://zoom.us/j/123456",
      venueName: null,
      city: null,
      latitude: null,
    });
  });

  it("refuses a start in the past and a category that's switched off", async () => {
    const organizer = await createOrganizer(db);
    expect(await errorCode(createEventDraft(db, organizer.id, parse({ startDate: "2026-12-01", endDate: "2026-12-01" }), now))).toBe("VALIDATION_ERROR");

    const [hidden] = await db.insert(categories).values({ slug: `old-${randomUUID().slice(0, 6)}`, name: "Old", isActive: false }).returning();
    expect(await errorCode(createEventDraft(db, organizer.id, parse({ categoryId: hidden.id }), now))).toBe("VALIDATION_ERROR");
  });
});

describe("the details schema", () => {
  const problems = (overrides: Partial<EventDetailsInput>) =>
    eventDetailsSchema.safeParse(input(overrides)).error?.issues.map((issue) => issue.path[0]) ?? [];

  it("needs the end after the start, and at most 30 days later", () => {
    expect(problems({ endTime: "18:00" })).toEqual(["endTime"]);
    expect(problems({ endDate: "2027-04-01" })).toEqual(["endDate"]);
  });

  it("needs a full venue in person and a https link online", () => {
    expect(problems({ venueName: "", city: "", state: "" }).sort()).toEqual(["city", "state", "venueName"]);
    expect(problems({ mapLink: "https://maps.app.goo.gl/abc" })).toEqual(["mapLink"]);
    expect(problems({ format: "online", onlineUrl: "http://zoom.us/j/1" })).toEqual(["onlineUrl"]);
    expect(problems({ format: "online", onlineUrl: "https://zoom.us/j/1", venueName: "" })).toEqual([]);
  });
});

describe("editing", () => {
  it("changes only the organizer's own editable events", async () => {
    const owner = await createOrganizer(db);
    const other = await createOrganizer(db);
    const { id } = await createEventDraft(db, owner.id, parse(), now);

    await updateEventDetails(db, owner.id, id, parse({ title: "Lagos Jazz Night", startTime: "20:00" }), now);
    expect(await getOrganizerEvent(db, owner.id, id)).toMatchObject({ title: "Lagos Jazz Night", startsAt: new Date("2027-02-20T19:00:00Z") });

    // Someone else's event is the same as no event.
    expect(await errorCode(updateEventDetails(db, other.id, id, parse(), now))).toBe("NOT_FOUND");
    expect(await getOrganizerEvent(db, other.id, id)).toBeNull();

    await db.update(events).set({ status: "pending_review" }).where(eq(events.id, id));
    expect(await errorCode(updateEventDetails(db, owner.id, id, parse(), now))).toBe("CONFLICT");
  });

  it("lists only the organizer's own events", async () => {
    const owner = await createOrganizer(db);
    const other = await createOrganizer(db);
    await createEventDraft(db, owner.id, parse(), now);
    await createEventDraft(db, other.id, parse(), now);

    const listed = await listOrganizerEvents(db, owner.id);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ status: "draft", sold: 0, capacity: 0 });
  });
});

// An event with one ticket type, as the organizer would set it up.
async function eventWithTier(visibility: "public" | "hidden" = "public", overrides: Partial<EventDetailsInput> = {}) {
  const organizer = await createOrganizer(db);
  const { id } = await createEventDraft(db, organizer.id, parse(overrides), now);
  const [tier] = await db
    .insert(ticketTiers)
    .values({
      eventId: id,
      name: "Regular",
      priceMinor: 500_000,
      quantity: 100,
      visibility,
      salesStartAt: new Date("2027-01-01T08:00:00Z"),
      salesEndAt: new Date("2027-02-20T17:00:00Z"),
    })
    .returning();
  return { organizer, id, tier };
}

const auditActions = async (eventId: string) =>
  (await db.select({ action: auditLogs.action }).from(auditLogs).where(and(eq(auditLogs.targetType, "event"), eq(auditLogs.targetId, eventId)))).map(
    (row) => row.action,
  );

describe("publishing and deleting drafts", () => {
  it("needs a ticket type buyers can see, then publishes directly without review", async () => {
    const hidden = await eventWithTier("hidden");
    expect(await errorCode(submitEventForReview(db, hidden.organizer.userId, hidden.organizer.id, hidden.id, now))).toBe("CONFLICT");

    const { organizer, id } = await eventWithTier();
    const other = await createOrganizer(db);
    expect(await errorCode(submitEventForReview(db, other.userId, other.id, id, now))).toBe("NOT_FOUND");

    await submitEventForReview(db, organizer.userId, organizer.id, id, now);
    expect(await getOrganizerEvent(db, organizer.id, id)).toMatchObject({ status: "published", publishedAt: now });
    expect(await errorCode(submitEventForReview(db, organizer.userId, organizer.id, id, now))).toBe("CONFLICT");
    expect(await auditActions(id)).toEqual(["event.published"]);

    // Legacy pending_review events can still be withdrawn back to draft.
    await db.update(events).set({ status: "pending_review" }).where(eq(events.id, id));
    await withdrawEventFromReview(db, organizer.userId, organizer.id, id);
    expect((await getOrganizerEvent(db, organizer.id, id))?.status).toBe("draft");
    expect(await errorCode(withdrawEventFromReview(db, organizer.userId, organizer.id, id))).toBe("CONFLICT");
  });

  it("refuses an event whose date has passed", async () => {
    const { organizer, id } = await eventWithTier();
    const later = new Date("2027-02-21T00:00:00Z");
    expect(await errorCode(submitEventForReview(db, organizer.userId, organizer.id, id, later))).toBe("CONFLICT");
  });

  it("deletes only the organizer's own draft or rejected events", async () => {
    const { organizer, id } = await eventWithTier();
    const other = await createOrganizer(db);
    expect(await errorCode(deleteEventDraft(db, other.id, id))).toBe("NOT_FOUND");

    await deleteEventDraft(db, organizer.id, id);
    expect(await getOrganizerEvent(db, organizer.id, id)).toBeNull();

    const live = await eventWithTier();
    await submitEventForReview(db, live.organizer.userId, live.organizer.id, live.id, now);
    expect(await errorCode(deleteEventDraft(db, live.organizer.id, live.id))).toBe("CONFLICT");
  });
});

describe("editing a live event", () => {
  it("keeps the date, place and policies fixed once tickets have sold, but not the wording", async () => {
    const { organizer, id, tier } = await eventWithTier();
    await db.update(events).set({ status: "published" }).where(eq(events.id, id));

    // Before any sales, everything can still change.
    expect(await updateEventDetails(db, organizer.id, id, parse({ startTime: "18:00" }), now)).toMatchObject({ live: true });

    await db.update(ticketTiers).set({ soldCount: 3 }).where(eq(ticketTiers.id, tier.id));
    const refused = await updateEventDetails(db, organizer.id, id, parse({ startTime: "20:00", refundPolicy: "no_refunds", city: "Abuja", state: "FCT" }), now).then(
      () => null,
      (error: { fields?: Record<string, string[]> }) => Object.keys(error.fields ?? {}).sort(),
    );
    expect(refused).toEqual(["city", "refundPolicy", "startDate", "startTime", "state"]);

    await updateEventDetails(db, organizer.id, id, parse({ startTime: "18:00", title: "Lagos Jazz Evening: Encore", venueName: "Muri Okunola Park, Gate B" }), now);
    expect(await getOrganizerEvent(db, organizer.id, id)).toMatchObject({ title: "Lagos Jazz Evening: Encore", startsAt: new Date("2027-02-20T17:00:00Z") });
  });
});

describe("repeating weekly", () => {
  it("copies the event and its ticket types as drafts, a week apart, with nothing sold", async () => {
    const { organizer, id, tier } = await eventWithTier();
    await db.update(ticketTiers).set({ soldCount: 7 }).where(eq(ticketTiers.id, tier.id));
    await db.update(events).set({ status: "published" }).where(eq(events.id, id));

    expect(await copyEventWeekly(db, organizer.id, id, 2)).toBe(2);
    const source = await getOrganizerEvent(db, organizer.id, id);
    const copies = await listSeriesEvents(db, organizer.id, source!.seriesId!, id);
    expect(copies.map((c) => [c.status, c.startsAt.toISOString()])).toEqual([
      ["draft", "2027-02-27T18:00:00.000Z"],
      ["draft", "2027-03-06T18:00:00.000Z"],
    ]);
    const [copiedTier] = await db.select().from(ticketTiers).where(eq(ticketTiers.eventId, copies[0].id));
    expect(copiedTier).toMatchObject({
      name: "Regular",
      priceMinor: 500_000,
      soldCount: 0,
      salesStartAt: new Date("2027-01-08T08:00:00Z"),
      salesEndAt: new Date("2027-02-27T17:00:00Z"),
    });

    // Running it again only fills the weeks that are missing.
    expect(await copyEventWeekly(db, organizer.id, id, 3)).toBe(1);
    expect(await listSeriesEvents(db, organizer.id, source!.seriesId!, id)).toHaveLength(3);
    expect(await errorCode(copyEventWeekly(db, organizer.id, id, 13))).toBe("VALIDATION_ERROR");
    const other = await createOrganizer(db);
    expect(await errorCode(copyEventWeekly(db, other.id, id, 1))).toBe("NOT_FOUND");
  });

  it("keeps the local start time across a clock change", async () => {
    const { organizer, id } = await eventWithTier("public", { timezone: "Europe/London", startDate: "2027-03-20", endDate: "2027-03-20" });
    await copyEventWeekly(db, organizer.id, id, 1);
    const source = await getOrganizerEvent(db, organizer.id, id);
    const [copy] = await listSeriesEvents(db, organizer.id, source!.seriesId!, id);
    // 7pm GMT, then 7pm BST after the clocks go forward on 28 March.
    expect(source!.startsAt.toISOString()).toBe("2027-03-20T19:00:00.000Z");
    expect(copy.startsAt.toISOString()).toBe("2027-03-27T19:00:00.000Z");
  });
});

describe("the preview", () => {
  it("shows the organizer their own unpublished event and nobody else", async () => {
    const { organizer, id } = await eventWithTier();
    const other = await createOrganizer(db);
    expect((await getEventPreview(db, organizer.id, id, now))?.title).toBe("Lagos Jazz Evening");
    expect(await getEventPreview(db, other.id, id, now)).toBeNull();
  });
});
