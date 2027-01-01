"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";

import { getDb } from "@/db";
import { EVENTS_TAG, eventTag } from "@/features/discovery/queries";
import { currentOrganizer } from "@/features/organizers/current";
import { rateLimit } from "@/lib/rate-limit";
import { fail, ok, toResult, type Result } from "@/lib/result";

import { eventDetailsSchema } from "./schemas";
import { copyEventWeekly, createEventDraft, deleteEventDraft, submitEventForReview, updateEventDetails, withdrawEventFromReview } from "./service";

function parseDetails(raw: unknown) {
  const parsed = eventDetailsSchema.safeParse(raw);
  return parsed.success
    ? { data: parsed.data }
    : { failure: fail("VALIDATION_ERROR", "Some fields need attention.", z.flattenError(parsed.error).fieldErrors) };
}

export async function createEventDraftAction(raw: unknown): Promise<Result<{ id: string }>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const details = parseDetails(raw);
  if (details.failure) return details.failure;
  if (!(await rateLimit("event-create", organizer.user.id, 30, "1 h"))) {
    return fail("RATE_LIMITED", "You've created a lot of events in the last hour. Try again later.");
  }

  try {
    return ok(await createEventDraft(getDb(), organizer.organizerId, details.data, new Date()));
  } catch (error) {
    return toResult(error);
  }
}

export async function updateEventDetailsAction(eventId: unknown, raw: unknown): Promise<Result<null>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const id = z.uuid().safeParse(eventId);
  if (!id.success) return fail("NOT_FOUND", "Event not found.");
  const details = parseDetails(raw);
  if (details.failure) return details.failure;

  try {
    const { slug, live } = await updateEventDetails(getDb(), organizer.organizerId, id.data, details.data, new Date());
    // A live event's page is cached: show the change on the next visit.
    if (live) {
      updateTag(EVENTS_TAG);
      updateTag(eventTag(slug));
    }
    return ok(null);
  } catch (error) {
    return toResult(error);
  }
}

export async function submitEventForReviewAction(eventId: string): Promise<Result<null>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const id = z.uuid().safeParse(eventId);
  if (!id.success) return fail("NOT_FOUND", "Event not found.");

  try {
    const { slug } = await submitEventForReview(getDb(), organizer.user.id, organizer.organizerId, id.data, new Date());
    updateTag(EVENTS_TAG);
    updateTag(eventTag(slug));
  } catch (error) {
    return toResult(error);
  }
  refresh();
  return ok(null);
}

export async function deleteEventDraftAction(eventId: unknown): Promise<Result<null>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const id = z.uuid().safeParse(eventId);
  if (!id.success) return fail("NOT_FOUND", "Event not found.");

  try {
    await deleteEventDraft(getDb(), organizer.organizerId, id.data);
  } catch (error) {
    return toResult(error);
  }
  refresh();
  return ok(null);
}

export async function withdrawEventFromReviewAction(eventId: string): Promise<Result<null>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const id = z.uuid().safeParse(eventId);
  if (!id.success) return fail("NOT_FOUND", "Event not found.");

  try {
    await withdrawEventFromReview(getDb(), organizer.user.id, organizer.organizerId, id.data);
  } catch (error) {
    return toResult(error);
  }
  refresh();
  return ok(null);
}

export async function copyEventWeeklyAction(eventId: string, weeks: number): Promise<Result<{ created: number }>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const id = z.uuid().safeParse(eventId);
  if (!id.success) return fail("NOT_FOUND", "Event not found.");
  if (!(await rateLimit("event-copy", organizer.user.id, 20, "1 h"))) {
    return fail("RATE_LIMITED", "You've copied a lot of events in the last hour. Try again later.");
  }

  try {
    const created = await copyEventWeekly(getDb(), organizer.organizerId, id.data, weeks);
    refresh();
    return ok({ created });
  } catch (error) {
    return toResult(error);
  }
}
