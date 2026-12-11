"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";

import { getDb } from "@/db";
import { EVENTS_TAG, eventTag, organizerTag } from "@/features/discovery/queries";
import { payoutDeps } from "@/features/payments/deps";
import { sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { fail, ok, toResult, type Result } from "@/lib/result";

import { currentAdmin } from "./current";
import { decideEvent, setFeatured } from "./events";
import { approvePayout, rejectPayout, sendPayout, settleTransfer, transferReference } from "./payouts";
import { eventDecisionSchema, payoutRejectSchema, suspendSchema } from "./schemas";
import { reactivateUser, setAdmin, suspendUser } from "./users";

async function run(task: (actorId: string) => Promise<void>): Promise<Result<null>> {
  const admin = await currentAdmin();
  if ("ok" in admin) return admin;
  try {
    await task(admin.user.id);
  } catch (error) {
    return toResult(error);
  }
  refresh();
  return ok(null);
}

const userId = (raw: unknown) => z.uuid().safeParse(raw);

export async function suspendUserAction(rawUserId: unknown, raw: unknown): Promise<Result<null>> {
  const id = userId(rawUserId);
  if (!id.success) return fail("NOT_FOUND", "User not found.");
  const input = suspendSchema.safeParse(raw);
  if (!input.success) return fail("VALIDATION_ERROR", "Say why, for the audit log.", z.flattenError(input.error).fieldErrors);
  return run((actorId) => suspendUser(getDb(), actorId, id.data, input.data.reason));
}

export async function reactivateUserAction(rawUserId: string): Promise<Result<null>> {
  const id = userId(rawUserId);
  if (!id.success) return fail("NOT_FOUND", "User not found.");
  return run((actorId) => reactivateUser(getDb(), actorId, id.data));
}

export async function setAdminAction(rawUserId: string, makeAdmin: boolean): Promise<Result<null>> {
  const id = userId(rawUserId);
  if (!id.success || typeof makeAdmin !== "boolean") return fail("NOT_FOUND", "User not found.");
  return run((actorId) => setAdmin(getDb(), actorId, id.data, makeAdmin));
}

// Public listings and the event's page are cached; a change of status must show at once.
function refreshPublicPages(slug: string, organizerSlug: string | null) {
  updateTag(EVENTS_TAG);
  updateTag(eventTag(slug));
  if (organizerSlug) updateTag(organizerTag(organizerSlug));
}

export async function decideEventAction(rawEventId: unknown, raw: unknown): Promise<Result<null>> {
  const id = z.uuid().safeParse(rawEventId);
  if (!id.success) return fail("NOT_FOUND", "Event not found.");
  const decision = eventDecisionSchema.safeParse(raw);
  if (!decision.success) return fail("VALIDATION_ERROR", "Add a reason for the organizer.", z.flattenError(decision.error).fieldErrors);
  return run(async (actorId) => {
    const changed = await decideEvent(getDb(), { send: sendEmail, appUrl: env().NEXT_PUBLIC_APP_URL }, actorId, id.data, decision.data, new Date());
    refreshPublicPages(changed.slug, changed.organizerSlug);
  });
}

export async function setFeaturedAction(rawEventId: string, featured: boolean): Promise<Result<null>> {
  const id = z.uuid().safeParse(rawEventId);
  if (!id.success || typeof featured !== "boolean") return fail("NOT_FOUND", "Event not found.");
  return run(async (actorId) => {
    const { slug } = await setFeatured(getDb(), actorId, id.data, featured);
    updateTag(EVENTS_TAG);
    updateTag(eventTag(slug));
  });
}

const payoutId = (raw: unknown) => z.uuid().safeParse(raw);

export async function approvePayoutAction(rawPayoutId: string): Promise<Result<null>> {
  const id = payoutId(rawPayoutId);
  if (!id.success) return fail("NOT_FOUND", "Payout not found.");
  return run((actorId) => approvePayout(getDb(), actorId, id.data, new Date()));
}

export async function rejectPayoutAction(rawPayoutId: unknown, raw: unknown): Promise<Result<null>> {
  const id = payoutId(rawPayoutId);
  if (!id.success) return fail("NOT_FOUND", "Payout not found.");
  const input = payoutRejectSchema.safeParse(raw);
  if (!input.success) return fail("VALIDATION_ERROR", "Tell the organizer why.", z.flattenError(input.error).fieldErrors);
  return run((actorId) => rejectPayout(getDb(), payoutDeps(), actorId, id.data, input.data.reason, new Date()));
}

export async function sendPayoutAction(rawPayoutId: string): Promise<Result<null>> {
  const id = payoutId(rawPayoutId);
  if (!id.success) return fail("NOT_FOUND", "Payout not found.");
  return run(async (actorId) => {
    const status = await sendPayout(getDb(), payoutDeps(), actorId, id.data, new Date());
    // Shown under the button: the row leaves the queue on the next load.
    if (status === "failed") throw new AppError("UPSTREAM", "Paystack refused the transfer. The money is back in the organizer's balance and they've been told.");
  });
}

// Asks Paystack about a transfer still marked as sending, in case its webhook was missed.
export async function checkPayoutAction(rawPayoutId: string): Promise<Result<null>> {
  const id = payoutId(rawPayoutId);
  if (!id.success) return fail("NOT_FOUND", "Payout not found.");
  return run(async () => {
    await settleTransfer(getDb(), payoutDeps(), transferReference(id.data), new Date());
  });
}
