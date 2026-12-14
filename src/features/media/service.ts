import { randomBytes } from "node:crypto";

import { and, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { destroyImage, imageUrl, publicIdFromUrl, signedUpload, type CloudinaryConfig } from "@/lib/cloudinary";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";

const { auditLogs, events, organizerProfiles } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export type ImageKind = "banner" | "logo";

// Where each image goes on Cloudinary, and the most that's kept of it. Every upload gets its own
// path: an image waiting for review must never replace the approved one's file.
export const IMAGES: Record<ImageKind, { prefix: (targetId: string) => string; transformation: string }> = {
  banner: { prefix: (eventId) => `cronticket/events/${eventId}/banner-`, transformation: "c_limit,w_2400,h_2400" },
  logo: { prefix: (organizerId) => `cronticket/organizers/${organizerId}/logo-`, transformation: "c_limit,w_800,h_800" },
};
const NONCE = /^[a-f0-9]{16}$/;

// The same statuses as editing an event's details (features/events/service.ts).
const BANNER_EDITABLE = new Set(["draft", "rejected", "published"]);

// The signed-in user and the organizer profile they act for.
export type Actor = { userId: string; organizerId: string };

// What changed, for the caller: which cached public pages to refresh, whether the image is waiting
// for review, and the files no longer used, to delete from Cloudinary once the change is saved.
export type ImageChange = { organizerSlug: string; eventSlug: string | null; publicChange: boolean; pending: boolean; discard: string[] };

const unused = (...urls: (string | null)[]) => urls.filter((url): url is string => url !== null);

// The target of an upload, checked against the signed-in organizer: their own profile for a logo,
// one of their events, while it can be edited, for a banner.
async function targetFor(db: Db, organizerId: string, kind: ImageKind, eventId: string | null): Promise<string> {
  if (kind === "logo") return organizerId;
  if (!eventId) throw new AppError("NOT_FOUND", "Event not found.");
  const [event] = await db.select({ status: events.status }).from(events).where(and(eq(events.id, eventId), eq(events.organizerId, organizerId)));
  if (!event) throw new AppError("NOT_FOUND", "Event not found.");
  if (!BANNER_EDITABLE.has(event.status)) throw new AppError("CONFLICT", "This event can't be changed right now.");
  return eventId;
}

// Signed fields for the browser to upload one image straight to Cloudinary, to a new path.
export async function startUpload(db: Db, config: CloudinaryConfig, organizerId: string, kind: ImageKind, eventId: string | null, now: Date) {
  const target = await targetFor(db, organizerId, kind, eventId);
  const publicId = IMAGES[kind].prefix(target) + randomBytes(8).toString("hex");
  return signedUpload(config, { publicId, transformation: IMAGES[kind].transformation }, now);
}

export type Uploaded = { publicId: string; version: number };

// Records an upload the browser says has finished. Only a path this organizer could have been given
// for this target is accepted, and the address is built here. A logo, or the banner of a live event,
// waits for an admin; a draft's banner applies at once, since the whole event is reviewed on submission.
// Every change is audited with its address, so a scam image can be traced even after it's replaced.
export async function saveUpload(db: Db, cloudName: string, actor: Actor, kind: ImageKind, eventId: string | null, uploaded: Uploaded): Promise<ImageChange> {
  const target = await targetFor(db, actor.organizerId, kind, eventId);
  const prefix = IMAGES[kind].prefix(target);
  if (!uploaded.publicId.startsWith(prefix) || !NONCE.test(uploaded.publicId.slice(prefix.length))) {
    throw new AppError("VALIDATION_ERROR", "That upload isn't for this image.");
  }
  const url = imageUrl(cloudName, uploaded.publicId, uploaded.version);

  return db.transaction(async (tx) => {
    const [organizer] = await tx.select().from(organizerProfiles).where(eq(organizerProfiles.id, actor.organizerId)).for("update");
    if (kind === "logo") {
      await tx.update(organizerProfiles).set({ pendingLogoUrl: url }).where(eq(organizerProfiles.id, organizer.id));
      await tx.insert(auditLogs).values({ actorId: actor.userId, action: "organizer.logo_submitted", targetType: "organizer_profile", targetId: organizer.id, metadata: { url } });
      return { organizerSlug: organizer.slug, eventSlug: null, publicChange: false, pending: true, discard: unused(organizer.pendingLogoUrl) };
    }

    const [event] = await tx.select().from(events).where(and(eq(events.id, target), eq(events.organizerId, organizer.id))).for("update");
    if (!event || !BANNER_EDITABLE.has(event.status)) throw new AppError("CONFLICT", "This event changed while you were uploading. Reload and try again.");
    if (event.status === "published") {
      await tx.update(events).set({ pendingBannerUrl: url }).where(eq(events.id, event.id));
      await tx.insert(auditLogs).values({ actorId: actor.userId, action: "event.banner_submitted", targetType: "event", targetId: event.id, metadata: { url } });
      return { organizerSlug: organizer.slug, eventSlug: event.slug, publicChange: false, pending: true, discard: unused(event.pendingBannerUrl) };
    }
    await tx.update(events).set({ bannerUrl: url, pendingBannerUrl: null }).where(eq(events.id, event.id));
    await tx.insert(auditLogs).values({ actorId: actor.userId, action: "event.banner_changed", targetType: "event", targetId: event.id, metadata: { url } });
    return { organizerSlug: organizer.slug, eventSlug: event.slug, publicChange: false, pending: false, discard: unused(event.bannerUrl, event.pendingBannerUrl) };
  });
}

// Takes down the current image (back to the placeholder, at once: removing can't mislead anyone) or
// withdraws the one waiting for review.
export async function removeImage(db: Db, actor: Actor, kind: ImageKind, eventId: string | null, which: "current" | "pending"): Promise<ImageChange> {
  const target = await targetFor(db, actor.organizerId, kind, eventId);
  return db.transaction(async (tx) => {
    const [organizer] = await tx.select().from(organizerProfiles).where(eq(organizerProfiles.id, actor.organizerId)).for("update");
    const audit = { actorId: actor.userId, metadata: {} };
    if (kind === "logo") {
      const url = which === "current" ? organizer.logoUrl : organizer.pendingLogoUrl;
      await tx.update(organizerProfiles).set(which === "current" ? { logoUrl: null } : { pendingLogoUrl: null }).where(eq(organizerProfiles.id, organizer.id));
      await tx.insert(auditLogs).values({ ...audit, action: `organizer.logo_${which === "current" ? "removed" : "withdrawn"}`, targetType: "organizer_profile", targetId: organizer.id });
      return { organizerSlug: organizer.slug, eventSlug: null, publicChange: which === "current", pending: false, discard: unused(url) };
    }
    const [event] = await tx.select().from(events).where(and(eq(events.id, target), eq(events.organizerId, organizer.id))).for("update");
    if (!event || !BANNER_EDITABLE.has(event.status)) throw new AppError("CONFLICT", "This event changed. Reload and try again.");
    const url = which === "current" ? event.bannerUrl : event.pendingBannerUrl;
    await tx.update(events).set(which === "current" ? { bannerUrl: null } : { pendingBannerUrl: null }).where(eq(events.id, event.id));
    await tx.insert(auditLogs).values({ ...audit, action: `event.banner_${which === "current" ? "removed" : "withdrawn"}`, targetType: "event", targetId: event.id });
    return { organizerSlug: organizer.slug, eventSlug: event.slug, publicChange: which === "current" && event.status === "published", pending: false, discard: unused(url) };
  });
}

// Deletes files nothing points to any more. Best effort and never throws: a leftover file costs a
// little storage, and the change it follows has already been saved.
export async function discardImages(config: CloudinaryConfig, urls: string[], now: Date): Promise<void> {
  for (const url of urls) {
    const publicId = publicIdFromUrl(config.cloudName, url);
    if (!publicId?.startsWith("cronticket/")) continue;
    await destroyImage(config, publicId, now).catch((error: unknown) => logger.warn("Unused Cloudinary image not deleted", { publicId, error: String(error) }));
  }
}
