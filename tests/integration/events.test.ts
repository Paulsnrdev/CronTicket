import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { categories, events } from "@/db/schema";
import { getOrganizerEvent, listOrganizerEvents, toDetailsInput } from "@/features/events/queries";
import { eventDetailsSchema, type EventDetailsInput } from "@/features/events/schemas";
import { createEventDraft, updateEventDetails } from "@/features/events/service";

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
