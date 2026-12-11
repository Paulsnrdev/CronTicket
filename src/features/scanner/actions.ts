"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { getDb } from "@/db";
import { currentOrganizer } from "@/features/organizers/current";
import { sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { fail, ok, toResult, type Result } from "@/lib/result";
import { getCurrentUser } from "@/server/session";

import { inviteScannerSchema, inviteTokenSchema } from "./schemas";
import { acceptScannerInvite, inviteScanner, removeScanner, revokeInvite } from "./staff";

export async function inviteScannerAction(eventId: unknown, raw: unknown): Promise<Result<null>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const id = z.uuid().safeParse(eventId);
  if (!id.success) return fail("NOT_FOUND", "Event not found.");
  const parsed = inviteScannerSchema.safeParse(raw);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Check the email address.", z.flattenError(parsed.error).fieldErrors);
  // Each invite emails an address the organizer typed: keep that from becoming a spam relay.
  if (!(await rateLimit("scanner-invite", organizer.user.id, 30, "1 h"))) {
    return fail("RATE_LIMITED", "Too many invitations. Try again in an hour.");
  }

  try {
    await inviteScanner(
      getDb(),
      { send: sendEmail, appUrl: env().NEXT_PUBLIC_APP_URL },
      organizer.user,
      organizer.organizerId,
      { eventId: id.data, email: parsed.data.email },
      new Date(),
    );
  } catch (error) {
    return toResult(error);
  }
  refresh();
  return ok(null);
}

export async function revokeInviteAction(inviteId: string): Promise<Result<null>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const id = z.uuid().safeParse(inviteId);
  if (!id.success) return fail("NOT_FOUND", "Invitation not found.");

  try {
    await revokeInvite(getDb(), organizer.user.id, organizer.organizerId, id.data);
  } catch (error) {
    return toResult(error);
  }
  refresh();
  return ok(null);
}

export async function removeScannerAction(staffId: string): Promise<Result<null>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const id = z.uuid().safeParse(staffId);
  if (!id.success) return fail("NOT_FOUND", "Scanner not found.");

  try {
    await removeScanner(getDb(), organizer.user.id, organizer.organizerId, id.data);
  } catch (error) {
    return toResult(error);
  }
  refresh();
  return ok(null);
}

export async function acceptScannerInviteAction(token: string): Promise<Result<null>> {
  const user = await getCurrentUser();
  if (!user) return fail("UNAUTHENTICATED", "Sign in to accept this invitation.");
  const parsed = inviteTokenSchema.safeParse(token);
  if (!parsed.success) return fail("NOT_FOUND", "This invitation isn't valid.");
  if (!(await rateLimit("scanner-accept", user.id, 20, "10 m"))) {
    return fail("RATE_LIMITED", "Too many attempts. Wait a few minutes and try again.");
  }

  try {
    await acceptScannerInvite(getDb(), { userId: user.id, token: parsed.data }, new Date());
  } catch (error) {
    return toResult(error);
  }
  // No refresh: the invite is used up, so the page would now be a 404. The button says it worked.
  return ok(null);
}
