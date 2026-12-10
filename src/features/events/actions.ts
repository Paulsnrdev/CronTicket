"use server";

import { z } from "zod";

import { getDb } from "@/db";
import { getOrganizerProfileForUser } from "@/features/organizers/queries";
import { rateLimit } from "@/lib/rate-limit";
import { fail, ok, toResult, type Result } from "@/lib/result";
import { getCurrentUser } from "@/server/session";

import { eventDetailsSchema } from "./schemas";
import { createEventDraft, updateEventDetails } from "./service";

// The organizer acting, from the session: the event's owner is never taken from the request.
async function currentOrganizer() {
  const user = await getCurrentUser();
  if (!user) return fail("UNAUTHENTICATED", "Sign in to continue.");
  if (user.role !== "organizer") return fail("FORBIDDEN", "Only organizers can manage events.");
  const profile = await getOrganizerProfileForUser(user.id);
  if (!profile) return fail("FORBIDDEN", "Only organizers can manage events.");
  return { user, organizerId: profile.id };
}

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
    await updateEventDetails(getDb(), organizer.organizerId, id.data, details.data, new Date());
    return ok(null);
  } catch (error) {
    return toResult(error);
  }
}
