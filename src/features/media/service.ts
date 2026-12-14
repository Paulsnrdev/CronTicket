import { and, eq, inArray } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { imageUrl, signedUpload, type CloudinaryConfig } from "@/lib/cloudinary";
import { AppError } from "@/lib/errors";

const { events, organizerProfiles } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export type ImageKind = "banner" | "logo";

// Where each image lives on Cloudinary, and the most that's kept of it. One fixed path per event or
// organizer: a new upload replaces the old image, so nothing piles up.
const IMAGES: Record<ImageKind, { publicId: (targetId: string) => string; transformation: string }> = {
  banner: { publicId: (eventId) => `cronticket/events/${eventId}/banner`, transformation: "c_limit,w_2400,h_2400" },
  logo: { publicId: (organizerId) => `cronticket/organizers/${organizerId}/logo`, transformation: "c_limit,w_800,h_800" },
};

// The same statuses as editing an event's details (features/events/service.ts).
const BANNER_EDITABLE = ["draft", "rejected", "published"] as const;

// The organizer's own event, if its banner can change now. Returns what refreshing its pages needs.
async function ownBannerEvent(db: Db, organizerId: string, eventId: string) {
  const [event] = await db
    .select({ id: events.id, slug: events.slug, status: events.status, organizerSlug: organizerProfiles.slug })
    .from(events)
    .innerJoin(organizerProfiles, eq(organizerProfiles.id, events.organizerId))
    .where(and(eq(events.id, eventId), eq(events.organizerId, organizerId)));
  if (!event) throw new AppError("NOT_FOUND", "Event not found.");
  if (!(BANNER_EDITABLE as readonly string[]).includes(event.status)) throw new AppError("CONFLICT", "This event can't be changed right now.");
  return event;
}

// The target of an upload, checked against the signed-in organizer: their own profile for a logo,
// one of their events for a banner.
async function targetFor(db: Db, organizerId: string, kind: ImageKind, eventId: string | null): Promise<string> {
  if (kind === "logo") return organizerId;
  if (!eventId) throw new AppError("NOT_FOUND", "Event not found.");
  return (await ownBannerEvent(db, organizerId, eventId)).id;
}

// Signed fields for the browser to upload one image straight to Cloudinary.
export async function startUpload(db: Db, config: CloudinaryConfig, organizerId: string, kind: ImageKind, eventId: string | null, now: Date) {
  const target = await targetFor(db, organizerId, kind, eventId);
  return signedUpload(config, { publicId: IMAGES[kind].publicId(target), transformation: IMAGES[kind].transformation }, now);
}

export type Uploaded = { publicId: string; version: number };

// Records an upload the browser says has finished. Only the public id this organizer was given for
// this target is accepted, and the address is built here, so nothing else can be stored.
export async function saveUpload(db: Db, cloudName: string, organizerId: string, kind: ImageKind, eventId: string | null, uploaded: Uploaded) {
  const target = await targetFor(db, organizerId, kind, eventId);
  if (uploaded.publicId !== IMAGES[kind].publicId(target)) throw new AppError("VALIDATION_ERROR", "That upload isn't for this image.");
  return setImage(db, organizerId, kind, target, imageUrl(cloudName, uploaded.publicId, uploaded.version));
}

// Goes back to the placeholder. The file stays on Cloudinary and is replaced by the next upload.
export async function removeImage(db: Db, organizerId: string, kind: ImageKind, eventId: string | null) {
  const target = await targetFor(db, organizerId, kind, eventId);
  return setImage(db, organizerId, kind, target, null);
}

// Returns what the caller needs to refresh cached pages: the event's slug and whether it's live,
// and the organizer's slug.
async function setImage(db: Db, organizerId: string, kind: ImageKind, target: string, url: string | null) {
  if (kind === "logo") {
    const [organizer] = await db.update(organizerProfiles).set({ logoUrl: url }).where(eq(organizerProfiles.id, organizerId)).returning({ slug: organizerProfiles.slug });
    return { organizerSlug: organizer.slug, eventSlug: null, live: true };
  }
  const [event] = await db
    .update(events)
    .set({ bannerUrl: url })
    .where(and(eq(events.id, target), eq(events.organizerId, organizerId), inArray(events.status, [...BANNER_EDITABLE])))
    .returning({ slug: events.slug, status: events.status, organizerId: events.organizerId });
  if (!event) throw new AppError("CONFLICT", "This event changed while you were uploading. Reload and try again.");
  const [organizer] = await db.select({ slug: organizerProfiles.slug }).from(organizerProfiles).where(eq(organizerProfiles.id, organizerId));
  return { organizerSlug: organizer.slug, eventSlug: event.slug, live: event.status === "published" };
}
