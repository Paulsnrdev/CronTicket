"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";

import { getDb } from "@/db";
import { EVENTS_TAG, eventTag, organizerTag } from "@/features/discovery/queries";
import { currentOrganizer } from "@/features/organizers/current";
import type { CloudinaryConfig } from "@/lib/cloudinary";
import { fail, ok, toResult, type Result } from "@/lib/result";

import { cloudinaryConfig } from "./config";
import { discardImages, removeImage, saveUpload, startUpload, type ImageChange } from "./service";

const kindSchema = z.enum(["banner", "logo"]);
const uploadedSchema = z.object({ publicId: z.string().min(1).max(255), version: z.int().positive() });
const whichSchema = z.enum(["current", "pending"]);

// Checks the request's shape and who's asking; the service checks they own the target.
async function prepare(rawKind: unknown, rawEventId: unknown) {
  const kind = kindSchema.safeParse(rawKind);
  const eventId = rawEventId === null ? { success: true as const, data: null } : z.uuid().safeParse(rawEventId);
  if (!kind.success || !eventId.success) return fail("NOT_FOUND", "Image not found.");
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const config = cloudinaryConfig();
  if (!config) return fail("UPSTREAM", "Image uploads aren't set up yet.");
  return { kind: kind.data, eventId: eventId.data, organizerId: organizer.organizerId, actor: { userId: organizer.user.id, organizerId: organizer.organizerId }, config };
}

// Refreshes what changed, then deletes the files nothing uses any more. Whether the new image is
// waiting for review goes back to the browser, to say so.
async function finish(config: CloudinaryConfig, change: ImageChange): Promise<Result<{ pending: boolean }>> {
  if (change.publicChange) {
    updateTag(EVENTS_TAG);
    updateTag(organizerTag(change.organizerSlug));
    if (change.eventSlug) updateTag(eventTag(change.eventSlug));
  }
  refresh();
  await discardImages(config, change.discard, new Date());
  return ok({ pending: change.pending });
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

export async function saveUploadAction(rawKind: unknown, rawEventId: unknown, raw: unknown): Promise<Result<{ pending: boolean }>> {
  const request = await prepare(rawKind, rawEventId);
  if ("ok" in request) return request;
  const uploaded = uploadedSchema.safeParse(raw);
  if (!uploaded.success) return fail("VALIDATION_ERROR", "That upload didn't finish. Try again.");
  let change: ImageChange;
  try {
    change = await saveUpload(getDb(), request.config.cloudName, request.actor, request.kind, request.eventId, uploaded.data);
  } catch (error) {
    return toResult(error);
  }
  return finish(request.config, change);
}

// Takes down the current image, or withdraws the one waiting for review.
export async function removeImageAction(rawKind: unknown, rawEventId: unknown, rawWhich: unknown): Promise<Result<{ pending: boolean }>> {
  const request = await prepare(rawKind, rawEventId);
  if ("ok" in request) return request;
  const which = whichSchema.safeParse(rawWhich);
  if (!which.success) return fail("NOT_FOUND", "Image not found.");
  let change: ImageChange;
  try {
    change = await removeImage(getDb(), request.actor, request.kind, request.eventId, which.data);
  } catch (error) {
    return toResult(error);
  }
  return finish(request.config, change);
}
