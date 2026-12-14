import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { events, organizerProfiles } from "@/db/schema";
import { removeImage, saveUpload, startUpload } from "@/features/media/service";
import { signParams } from "@/lib/cloudinary";
import { AppError } from "@/lib/errors";

import { createEvent, createOrganizer } from "../helpers/factories";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
const config = { cloudName: "cronticket-test", apiKey: "123456789012345", apiSecret: "test-secret-value" };
const now = new Date("2027-03-01T10:00:00Z");

beforeAll(async () => {
  ({ db } = await createTestDb());
});

async function expectError(promise: Promise<unknown>, code: string) {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

describe("event banners", () => {
  it("signs an upload to the event's own path and stores the address built from it", async () => {
    const { event, organizer } = await createEvent(db);
    const upload = await startUpload(db, config, organizer.id, "banner", event.id, now);
    const { api_key, signature, ...signed } = upload.fields;
    expect(signed.public_id).toBe(`cronticket/events/${event.id}/banner`);
    expect(api_key).toBe(config.apiKey);
    expect(signature).toBe(signParams(signed, config.apiSecret));

    await saveUpload(db, config.cloudName, organizer.id, "banner", event.id, { publicId: signed.public_id, version: 1803895200 });
    const [row] = await db.select().from(events).where(eq(events.id, event.id));
    expect(row.bannerUrl).toBe(`https://res.cloudinary.com/cronticket-test/image/upload/v1803895200/cronticket/events/${event.id}/banner`);

    await removeImage(db, organizer.id, "banner", event.id);
    expect((await db.select().from(events).where(eq(events.id, event.id)))[0].bannerUrl).toBeNull();
  });

  it("refuses another organizer's event, another path, and an event under review", async () => {
    const { event, organizer } = await createEvent(db);
    const other = await createOrganizer(db);
    await expectError(startUpload(db, config, other.id, "banner", event.id, now), "NOT_FOUND");
    await expectError(saveUpload(db, config.cloudName, other.id, "banner", event.id, { publicId: `cronticket/events/${event.id}/banner`, version: 1 }), "NOT_FOUND");

    const { event: second } = await createEvent(db);
    await expectError(saveUpload(db, config.cloudName, organizer.id, "banner", event.id, { publicId: `cronticket/events/${second.id}/banner`, version: 1 }), "VALIDATION_ERROR");

    await db.update(events).set({ status: "pending_review" }).where(eq(events.id, event.id));
    await expectError(startUpload(db, config, organizer.id, "banner", event.id, now), "CONFLICT");
  });
});

describe("organizer logos", () => {
  it("only ever writes the signed-in organizer's own logo", async () => {
    const organizer = await createOrganizer(db);
    const other = await createOrganizer(db);
    const upload = await startUpload(db, config, organizer.id, "logo", null, now);
    expect(upload.fields.public_id).toBe(`cronticket/organizers/${organizer.id}/logo`);

    await expectError(saveUpload(db, config.cloudName, organizer.id, "logo", null, { publicId: `cronticket/organizers/${other.id}/logo`, version: 2 }), "VALIDATION_ERROR");
    const changed = await saveUpload(db, config.cloudName, organizer.id, "logo", null, { publicId: upload.fields.public_id, version: 2 });
    expect(changed).toEqual({ organizerSlug: organizer.slug, eventSlug: null, live: true });
    const [row] = await db.select().from(organizerProfiles).where(eq(organizerProfiles.id, organizer.id));
    expect(row.logoUrl).toBe(`https://res.cloudinary.com/cronticket-test/image/upload/v2/cronticket/organizers/${organizer.id}/logo`);
    expect((await db.select().from(organizerProfiles).where(eq(organizerProfiles.id, other.id)))[0].logoUrl).toBeNull();
  });
});
