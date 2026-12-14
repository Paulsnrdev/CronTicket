"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";

import { getDb } from "@/db";
import { EVENTS_TAG, eventTag, organizerTag } from "@/features/discovery/queries";
import { currentOrganizer } from "@/features/organizers/current";
import { env } from "@/lib/env";
import { fail, ok, toResult, type Result } from "@/lib/result";

import { removeImage, saveUpload, startUpload } from "./service";

const kindSchema = z.enum(["banner", "logo"]);
const uploadedSchema = z.object({ publicId: z.string().min(1).max(255), version: z.int().positive() });

function cloudinary() {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = env();
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) return null;
  return { cloudName: CLOUDINARY_CLOUD_NAME, apiKey: CLOUDINARY_API_KEY, apiSecret: CLOUDINARY_API_SECRET };
}

// Checks the request's shape and who's asking; the service checks they own the target.
async function prepare(rawKind: unknown, rawEventId: unknown) {
  const kind = kindSchema.safeParse(rawKind);
  const eventId = rawEventId === null ? { success: true as const, data: null } : z.uuid().safeParse(rawEventId);
  if (!kind.success || !eventId.success) return fail("NOT_FOUND", "Image not found.");
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const config = cloudinary();
  if (!config) return fail("UPSTREAM", "Image uploads aren't set up yet.");
  return { kind: kind.data, eventId: eventId.data, organizerId: organizer.organizerId, config };
}

// A new logo shows on every event page; a banner only matters publicly once the event is live.
function refreshPages(changed: { organizerSlug: string; eventSlug: string | null; live: boolean }) {
  if (changed.live) {
    updateTag(EVENTS_TAG);
    updateTag(organizerTag(changed.organizerSlug));
    if (changed.eventSlug) updateTag(eventTag(changed.eventSlug));
  }
  refresh();
}

export async function startUploadAction(rawKind: unknown, rawEventId: unknown): Promise<Result<{ url: string; fields: Record<string, string> }>> {
  const request = await prepare(rawKind, rawEventId);
  if ("ok" in request) return request;
  try {
    return ok(await startUpload(getDb(), request.config, request.organizerId, request.kind, request.eventId, new Date()));
  } catch (error) {
    return toResult(error);
  }
}

export async function saveUploadAction(rawKind: unknown, rawEventId: unknown, raw: unknown): Promise<Result<null>> {
  const request = await prepare(rawKind, rawEventId);
  if ("ok" in request) return request;
  const uploaded = uploadedSchema.safeParse(raw);
  if (!uploaded.success) return fail("VALIDATION_ERROR", "That upload didn't finish. Try again.");
  try {
    refreshPages(await saveUpload(getDb(), request.config.cloudName, request.organizerId, request.kind, request.eventId, uploaded.data));
  } catch (error) {
    return toResult(error);
  }
  return ok(null);
}

export async function removeImageAction(rawKind: unknown, rawEventId: unknown): Promise<Result<null>> {
  const request = await prepare(rawKind, rawEventId);
  if ("ok" in request) return request;
  try {
    refreshPages(await removeImage(getDb(), request.organizerId, request.kind, request.eventId));
  } catch (error) {
    return toResult(error);
  }
  return ok(null);
}
