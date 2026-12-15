"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";

import { getDb } from "@/db";
import { EVENTS_TAG, eventTag } from "@/features/discovery/queries";
import { currentOrganizer } from "@/features/organizers/current";
import { adjustAvailable } from "@/features/reservations/inventory";
import { getRedis } from "@/lib/redis";
import type { FieldErrors } from "@/lib/errors";
import { fail, ok, toResult, type Result } from "@/lib/result";

import { tierListSchema, tierSchema } from "./schemas";
import { createTiers, deleteTier, updateTier, type TierChange } from "./service";

const stock = { adjust: (eventId: string, tierId: string, delta: number) => adjustAvailable(getRedis(), eventId, tierId, delta) };

// A live event's page is cached: show the change on the next visit.
function refreshPublic(change: TierChange) {
  if (!change.live) return;
  updateTag(EVENTS_TAG);
  updateTag(eventTag(change.eventSlug));
}

function parseTier(raw: unknown) {
  const parsed = tierSchema.safeParse(raw);
  return parsed.success
    ? { data: parsed.data }
    : { failure: fail("VALIDATION_ERROR", "Some fields need attention.", z.flattenError(parsed.error).fieldErrors) };
}

// Field errors keyed by full path ("tiers.1.price"), so each lands on the right ticket type.
function pathErrors(error: z.ZodError): FieldErrors {
  const fields: FieldErrors = {};
  for (const issue of error.issues) (fields[issue.path.join(".")] ??= []).push(issue.message);
  return fields;
}

export async function createTiersAction(eventId: unknown, raw: unknown): Promise<Result<null>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const id = z.uuid().safeParse(eventId);
  if (!id.success) return fail("NOT_FOUND", "Event not found.");
  const list = tierListSchema.safeParse(raw);
  if (!list.success) return fail("VALIDATION_ERROR", "Some fields need attention.", pathErrors(list.error));

  try {
    refreshPublic(await createTiers(getDb(), organizer.organizerId, id.data, list.data.tiers));
    return ok(null);
  } catch (error) {
    return toResult(error);
  }
}

export async function updateTierAction(tierId: unknown, raw: unknown): Promise<Result<null>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const id = z.uuid().safeParse(tierId);
  if (!id.success) return fail("NOT_FOUND", "Ticket type not found.");
  const tier = parseTier(raw);
  if (tier.failure) return tier.failure;

  try {
    refreshPublic(await updateTier(getDb(), stock, organizer.organizerId, id.data, tier.data));
    return ok(null);
  } catch (error) {
    return toResult(error);
  }
}

export async function deleteTierAction(tierId: unknown): Promise<Result<null>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const id = z.uuid().safeParse(tierId);
  if (!id.success) return fail("NOT_FOUND", "Ticket type not found.");

  try {
    refreshPublic(await deleteTier(getDb(), organizer.organizerId, id.data));
    refresh();
    return ok(null);
  } catch (error) {
    return toResult(error);
  }
}
