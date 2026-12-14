import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { auditLogs, events, notifications, organizerProfiles } from "@/db/schema";
import { approveImage, listPendingImages, rejectImage } from "@/features/admin/images";
import { removeImage, saveUpload, startUpload } from "@/features/media/service";
import { signParams } from "@/lib/cloudinary";
import { AppError } from "@/lib/errors";

import { createEvent, createOrganizer, createUser } from "../helpers/factories";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
const config = { cloudName: "cronticket-test", apiKey: "123456789012345", apiSecret: "test-secret-value" };
const now = new Date("2027-03-01T10:00:00Z");
const url = (publicId: string, version: number) => `https://res.cloudinary.com/cronticket-test/image/upload/v${version}/${publicId}`;
const as = (organizer: { id: string; userId: string }) => ({ userId: organizer.userId, organizerId: organizer.id });

beforeAll(async () => {
  ({ db } = await createTestDb());
});

async function expectError(promise: Promise<unknown>, code: string) {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

async function upload(organizer: { id: string; userId: string }, kind: "banner" | "logo", eventId: string | null, version: number) {
  const signed = await startUpload(db, config, organizer.id, kind, eventId, now);
  const publicId = signed.fields.public_id;
  const change = await saveUpload(db, config.cloudName, as(organizer), kind, eventId, { publicId, version });
  return { publicId, url: url(publicId, version), change };
}

const eventRow = async (id: string) => (await db.select().from(events).where(eq(events.id, id)))[0];
const organizerRow = async (id: string) => (await db.select().from(organizerProfiles).where(eq(organizerProfiles.id, id)))[0];

describe("event banners", () => {
  it("signs a new path for every upload, without overwrite, and applies a draft's banner at once", async () => {
    const { event, organizer } = await createEvent(db);
    const signed = await startUpload(db, config, organizer.id, "banner", event.id, now);
    const { api_key, signature, ...fields } = signed.fields;
    expect(fields.public_id).toMatch(new RegExp(`^cronticket/events/${event.id}/banner-[a-f0-9]{16}$`));
    expect(fields.overwrite).toBe("false");
    expect(api_key).toBe(config.apiKey);
    expect(signature).toBe(signParams(fields, config.apiSecret));
    expect((await startUpload(db, config, organizer.id, "banner", event.id, now)).fields.public_id).not.toBe(fields.public_id);

    const first = await upload(organizer, "banner", event.id, 1);
    expect(first.change).toMatchObject({ pending: false, publicChange: false, discard: [] });
    const second = await upload(organizer, "banner", event.id, 2);
    // The replaced file is handed back to be deleted.
    expect(second.change.discard).toEqual([first.url]);
    expect((await eventRow(event.id)).bannerUrl).toBe(second.url);

    const removed = await removeImage(db, as(organizer), "banner", event.id, "current");
    expect(removed.discard).toEqual([second.url]);
    expect((await eventRow(event.id)).bannerUrl).toBeNull();

    const audit = await db.select().from(auditLogs).where(eq(auditLogs.targetId, event.id));
    expect(audit.map((a) => a.action).sort()).toEqual(["event.banner_changed", "event.banner_changed", "event.banner_removed"]);
  });

  it("holds a live event's new banner for review and keeps the approved one up", async () => {
    const { event, organizer } = await createEvent(db);
    const approved = await upload(organizer, "banner", event.id, 1);
    await db.update(events).set({ status: "published" }).where(eq(events.id, event.id));

    const pending = await upload(organizer, "banner", event.id, 2);
    expect(pending.change).toMatchObject({ pending: true, publicChange: false, discard: [] });
    expect(await eventRow(event.id)).toMatchObject({ bannerUrl: approved.url, pendingBannerUrl: pending.url });

    // A second upload replaces the one waiting, not the live one.
    const newer = await upload(organizer, "banner", event.id, 3);
    expect(newer.change.discard).toEqual([pending.url]);
    expect(await eventRow(event.id)).toMatchObject({ bannerUrl: approved.url, pendingBannerUrl: newer.url });

    const withdrawn = await removeImage(db, as(organizer), "banner", event.id, "pending");
    expect(withdrawn).toMatchObject({ publicChange: false, discard: [newer.url] });
    expect(await eventRow(event.id)).toMatchObject({ bannerUrl: approved.url, pendingBannerUrl: null });
  });

  it("refuses another organizer's event, another path, and an event under review", async () => {
    const { event, organizer } = await createEvent(db);
    const other = await createOrganizer(db);
    await expectError(startUpload(db, config, other.id, "banner", event.id, now), "NOT_FOUND");
    const ownPath = (await startUpload(db, config, organizer.id, "banner", event.id, now)).fields.public_id;
    await expectError(saveUpload(db, config.cloudName, as(other), "banner", event.id, { publicId: ownPath, version: 1 }), "NOT_FOUND");

    const { event: second } = await createEvent(db);
    for (const publicId of [`cronticket/events/${second.id}/banner-0123456789abcdef`, `cronticket/events/${event.id}/banner`, `${ownPath}/x`]) {
      await expectError(saveUpload(db, config.cloudName, as(organizer), "banner", event.id, { publicId, version: 1 }), "VALIDATION_ERROR");
    }

    await db.update(events).set({ status: "pending_review" }).where(eq(events.id, event.id));
    await expectError(startUpload(db, config, organizer.id, "banner", event.id, now), "CONFLICT");
  });
});

describe("organizer logos", () => {
  it("always waits for review, and only ever touches the signed-in organizer's own logo", async () => {
    const organizer = await createOrganizer(db);
    const other = await createOrganizer(db);
    await expectError(saveUpload(db, config.cloudName, as(organizer), "logo", null, { publicId: `cronticket/organizers/${other.id}/logo-0123456789abcdef`, version: 2 }), "VALIDATION_ERROR");

    const sent = await upload(organizer, "logo", null, 2);
    expect(sent.change).toMatchObject({ pending: true, publicChange: false });
    expect(await organizerRow(organizer.id)).toMatchObject({ logoUrl: null, pendingLogoUrl: sent.url });
    expect(await organizerRow(other.id)).toMatchObject({ logoUrl: null, pendingLogoUrl: null });
  });
});

describe("image review", () => {
  it("approves exactly the image the admin saw, then hands back the old one to delete", async () => {
    const admin = await createUser(db);
    const { event, organizer } = await createEvent(db);
    const old = await upload(organizer, "banner", event.id, 1);
    await db.update(events).set({ status: "published" }).where(eq(events.id, event.id));
    const seen = await upload(organizer, "banner", event.id, 2);

    const queue = await listPendingImages(db);
    expect(queue).toContainEqual(
      expect.objectContaining({ kind: "banner", targetId: event.id, title: event.title, currentUrl: old.url, pendingUrl: seen.url }),
    );

    // The organizer swaps the image after the admin loaded the page: approving it must fail.
    const swapped = await upload(organizer, "banner", event.id, 3);
    await expectError(approveImage(db, admin.id, "banner", event.id, seen.url), "CONFLICT");
    expect((await eventRow(event.id)).bannerUrl).toBe(old.url);

    const decision = await approveImage(db, admin.id, "banner", event.id, swapped.url);
    expect(decision).toEqual({ organizerSlug: organizer.slug, eventSlug: event.slug, publicChange: true, discard: old.url });
    expect(await eventRow(event.id)).toMatchObject({ bannerUrl: swapped.url, pendingBannerUrl: null });
    await expectError(approveImage(db, admin.id, "banner", event.id, swapped.url), "CONFLICT");

    const [entry] = await db.select().from(auditLogs).where(eq(auditLogs.action, "event.banner_approved"));
    expect(entry).toMatchObject({ actorId: admin.id, targetId: event.id, metadata: { url: swapped.url } });
  });

  it("rejects with a reason the organizer is told, keeping their current logo", async () => {
    const admin = await createUser(db);
    const organizer = await createOrganizer(db);
    const first = await upload(organizer, "logo", null, 1);
    await approveImage(db, admin.id, "logo", organizer.id, first.url);
    const second = await upload(organizer, "logo", null, 2);

    const decision = await rejectImage(db, admin.id, "logo", organizer.id, second.url, "It shows a bank account for payments.");
    expect(decision).toMatchObject({ publicChange: false, discard: second.url });
    expect(await organizerRow(organizer.id)).toMatchObject({ logoUrl: first.url, pendingLogoUrl: null });

    const [notice] = await db.select().from(notifications).where(eq(notifications.userId, organizer.userId));
    expect(notice).toMatchObject({ type: "image_review", body: "It shows a bank account for payments.", link: "/organizer/profile" });
    const [entry] = await db.select().from(auditLogs).where(eq(auditLogs.action, "organizer.logo_rejected"));
    expect(entry.metadata).toEqual({ url: second.url, reason: "It shows a bank account for payments." });
  });
});
