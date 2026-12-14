import { asc, eq, isNotNull } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import type { ImageKind } from "@/features/media/service";
import { notify } from "@/features/notifications/service";
import { AppError } from "@/lib/errors";

const { auditLogs, events, organizerProfiles } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const QUEUE_LIMIT = 50;

export type PendingImage = {
  kind: ImageKind;
  // The event for a banner, the organizer profile for a logo.
  targetId: string;
  title: string;
  organizerName: string;
  currentUrl: string | null;
  pendingUrl: string;
};

// Banners of live events and organizer logos waiting for an admin.
export async function listPendingImages(db: Db): Promise<PendingImage[]> {
  const [banners, logos] = await Promise.all([
    db
      .select({ targetId: events.id, title: events.title, organizerName: organizerProfiles.displayName, currentUrl: events.bannerUrl, pendingUrl: events.pendingBannerUrl })
      .from(events)
      .innerJoin(organizerProfiles, eq(organizerProfiles.id, events.organizerId))
      .where(isNotNull(events.pendingBannerUrl))
      .orderBy(asc(events.startsAt))
      .limit(QUEUE_LIMIT),
    db
      .select({ targetId: organizerProfiles.id, organizerName: organizerProfiles.displayName, currentUrl: organizerProfiles.logoUrl, pendingUrl: organizerProfiles.pendingLogoUrl })
      .from(organizerProfiles)
      .where(isNotNull(organizerProfiles.pendingLogoUrl))
      .orderBy(asc(organizerProfiles.displayName))
      .limit(QUEUE_LIMIT),
  ]);
  return [
    ...banners.flatMap((row) => (row.pendingUrl ? [{ ...row, kind: "banner" as const, pendingUrl: row.pendingUrl }] : [])),
    ...logos.flatMap((row) => (row.pendingUrl ? [{ ...row, kind: "logo" as const, title: "Organizer logo", pendingUrl: row.pendingUrl }] : [])),
  ];
}

// What a decision changed: the cached pages to refresh and the file nothing uses any more.
export type ImageDecision = { organizerSlug: string; eventSlug: string | null; publicChange: boolean; discard: string | null };

type Locked = { organizerSlug: string; ownerId: string; eventSlug: string | null; live: boolean; currentUrl: string | null; pendingUrl: string | null };

// Locks the image's row and checks it's still the one the admin looked at: the organizer may have
// uploaded another since, and approving must never publish an image nobody has seen.
async function lockPending(tx: Db, kind: ImageKind, targetId: string, seenUrl: string): Promise<Locked> {
  let row: Locked | undefined;
  if (kind === "banner") {
    const [event] = await tx
      .select({ status: events.status, eventSlug: events.slug, currentUrl: events.bannerUrl, pendingUrl: events.pendingBannerUrl, organizerSlug: organizerProfiles.slug, ownerId: organizerProfiles.userId })
      .from(events)
      .innerJoin(organizerProfiles, eq(organizerProfiles.id, events.organizerId))
      .where(eq(events.id, targetId))
      .for("update", { of: events });
    if (event) row = { ...event, live: event.status === "published" };
  } else {
    const [organizer] = await tx
      .select({ organizerSlug: organizerProfiles.slug, ownerId: organizerProfiles.userId, currentUrl: organizerProfiles.logoUrl, pendingUrl: organizerProfiles.pendingLogoUrl })
      .from(organizerProfiles)
      .where(eq(organizerProfiles.id, targetId))
      .for("update");
    if (organizer) row = { ...organizer, eventSlug: null, live: true };
  }
  if (!row?.pendingUrl) throw new AppError("CONFLICT", "This image isn't waiting for review any more.");
  if (row.pendingUrl !== seenUrl) throw new AppError("CONFLICT", "The organizer uploaded a different image. Reload to see it.");
  return row;
}

async function setImages(tx: Db, kind: ImageKind, targetId: string, values: { current?: string; pending: null }) {
  if (kind === "banner") {
    await tx
      .update(events)
      .set({ ...(values.current ? { bannerUrl: values.current } : {}), pendingBannerUrl: null })
      .where(eq(events.id, targetId));
  } else {
    await tx
      .update(organizerProfiles)
      .set({ ...(values.current ? { logoUrl: values.current } : {}), pendingLogoUrl: null })
      .where(eq(organizerProfiles.id, targetId));
  }
}

const auditTarget = (kind: ImageKind) => (kind === "banner" ? { prefix: "event.banner", targetType: "event" } : { prefix: "organizer.logo", targetType: "organizer_profile" });

export async function approveImage(db: Db, actorId: string, kind: ImageKind, targetId: string, seenUrl: string): Promise<ImageDecision> {
  return db.transaction(async (tx) => {
    const row = await lockPending(tx, kind, targetId, seenUrl);
    await setImages(tx, kind, targetId, { current: seenUrl, pending: null });
    const { prefix, targetType } = auditTarget(kind);
    await tx.insert(auditLogs).values({ actorId, action: `${prefix}_approved`, targetType, targetId, metadata: { url: seenUrl } });
    return { organizerSlug: row.organizerSlug, eventSlug: row.eventSlug, publicChange: row.live, discard: row.currentUrl };
  });
}

// Drops the image and tells the organizer why. Their current image, if any, stays up.
export async function rejectImage(db: Db, actorId: string, kind: ImageKind, targetId: string, seenUrl: string, reason: string): Promise<ImageDecision> {
  const row = await db.transaction(async (tx) => {
    const locked = await lockPending(tx, kind, targetId, seenUrl);
    await setImages(tx, kind, targetId, { pending: null });
    const { prefix, targetType } = auditTarget(kind);
    await tx.insert(auditLogs).values({ actorId, action: `${prefix}_rejected`, targetType, targetId, metadata: { url: seenUrl, reason } });
    return locked;
  });
  await notify(db, row.ownerId, {
    type: "image_review",
    title: kind === "banner" ? "Your new event banner wasn't approved" : "Your new logo wasn't approved",
    body: reason,
    link: kind === "banner" ? `/organizer/events/${targetId}/edit` : "/organizer/profile",
  });
  return { organizerSlug: row.organizerSlug, eventSlug: row.eventSlug, publicChange: false, discard: seenUrl };
}
