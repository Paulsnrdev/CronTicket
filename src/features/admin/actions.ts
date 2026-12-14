"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";

import { getDb } from "@/db";
import { EVENTS_TAG, eventTag, organizerTag } from "@/features/discovery/queries";
import { cloudinaryConfig } from "@/features/media/config";
import { discardImages } from "@/features/media/service";
import { paymentDeps, payoutDeps, refundDeps } from "@/features/payments/deps";
import { declineSchema, refundReasonSchema } from "@/features/refunds/schemas";
import { approveRequest, declineRequest, markRefundFailed, refundOrder, type RefundOutcome } from "@/features/refunds/service";
import { sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { fail, ok, toResult, type Result } from "@/lib/result";

import { currentAdmin } from "./current";
import { decideEvent, setFeatured } from "./events";
import { approveImage, rejectImage, type ImageDecision } from "./images";
import { approvePayout, rejectPayout, sendPayout, settleTransfer, transferReference } from "./payouts";
import { recheckPayment } from "./transactions";
import { categorySchema, eventDecisionSchema, feeSettingsSchema, organizerNoteSchema, payoutRejectSchema, suspendSchema } from "./schemas";
import { addCategory, moveCategory, renameCategory, setCategoryActive, updateFeeSettings } from "./settings";
import { reactivateUser, setAdmin, suspendUser } from "./users";
import { decideVerification } from "./verifications";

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

const id = (raw: unknown) => z.uuid().safeParse(raw);

// A refund Paystack didn't confirm has still cancelled the tickets: show the page as it now is,
// and say what to do under the button.
function checkRefund(outcome: RefundOutcome) {
  if (outcome !== "unconfirmed") return;
  refresh();
  throw new AppError(
    "UPSTREAM",
    "Paystack didn't confirm the refund. The tickets are cancelled and the refund is pending: check the Paystack dashboard before doing anything else.",
  );
}

export async function refundOrderAction(rawOrderId: unknown, raw: unknown): Promise<Result<null>> {
  const orderId = id(rawOrderId);
  if (!orderId.success) return fail("NOT_FOUND", "Order not found.");
  const input = refundReasonSchema.safeParse(raw);
  if (!input.success) return fail("VALIDATION_ERROR", "Say why, for the audit log.", z.flattenError(input.error).fieldErrors);
  return run(async (actorId) => checkRefund(await refundOrder(getDb(), refundDeps(), actorId, orderId.data, input.data.note, new Date())));
}

export async function approveRefundRequestAction(rawRequestId: string): Promise<Result<null>> {
  const requestId = id(rawRequestId);
  if (!requestId.success) return fail("NOT_FOUND", "Refund request not found.");
  return run(async (actorId) => checkRefund(await approveRequest(getDb(), refundDeps(), actorId, requestId.data, new Date())));
}

export async function declineRefundRequestAction(rawRequestId: unknown, raw: unknown): Promise<Result<null>> {
  const requestId = id(rawRequestId);
  if (!requestId.success) return fail("NOT_FOUND", "Refund request not found.");
  const input = declineSchema.safeParse(raw);
  if (!input.success) return fail("VALIDATION_ERROR", "Tell the buyer why.", z.flattenError(input.error).fieldErrors);
  return run((actorId) => declineRequest(getDb(), refundDeps(), actorId, requestId.data, input.data.note, new Date()));
}

export async function markRefundFailedAction(rawRefundId: string): Promise<Result<null>> {
  const refundId = id(rawRefundId);
  if (!refundId.success) return fail("NOT_FOUND", "Refund not found.");
  return run((actorId) => markRefundFailed(getDb(), actorId, refundId.data));
}

export async function recheckPaymentAction(rawPaymentId: string): Promise<Result<null>> {
  const paymentId = id(rawPaymentId);
  if (!paymentId.success) return fail("NOT_FOUND", "Payment not found.");
  return run(async (actorId) => {
    await recheckPayment(getDb(), paymentDeps(), actorId, paymentId.data, new Date());
  });
}

export async function updateFeeSettingsAction(raw: unknown): Promise<Result<null>> {
  const input = feeSettingsSchema.safeParse(raw);
  if (!input.success) return fail("VALIDATION_ERROR", "Check the highlighted fields.", z.flattenError(input.error).fieldErrors);
  return run((actorId) => updateFeeSettings(getDb(), actorId, input.data));
}

// Category changes show in the public search filters, which are cached.
export async function addCategoryAction(raw: unknown): Promise<Result<null>> {
  const input = categorySchema.safeParse(raw);
  if (!input.success) return fail("VALIDATION_ERROR", "Name the category.", z.flattenError(input.error).fieldErrors);
  return run(async (actorId) => {
    await addCategory(getDb(), actorId, input.data.name);
    updateTag(EVENTS_TAG);
  });
}

export async function renameCategoryAction(rawCategoryId: unknown, raw: unknown): Promise<Result<null>> {
  const categoryId = id(rawCategoryId);
  if (!categoryId.success) return fail("NOT_FOUND", "Category not found.");
  const input = categorySchema.safeParse(raw);
  if (!input.success) return fail("VALIDATION_ERROR", "Name the category.", z.flattenError(input.error).fieldErrors);
  return run(async (actorId) => {
    await renameCategory(getDb(), actorId, categoryId.data, input.data.name);
    updateTag(EVENTS_TAG);
  });
}

export async function setCategoryActiveAction(rawCategoryId: string, isActive: boolean): Promise<Result<null>> {
  const categoryId = id(rawCategoryId);
  if (!categoryId.success || typeof isActive !== "boolean") return fail("NOT_FOUND", "Category not found.");
  return run(async (actorId) => {
    await setCategoryActive(getDb(), actorId, categoryId.data, isActive);
    updateTag(EVENTS_TAG);
  });
}

export async function moveCategoryAction(rawCategoryId: string, direction: "up" | "down"): Promise<Result<null>> {
  const categoryId = id(rawCategoryId);
  if (!categoryId.success || (direction !== "up" && direction !== "down")) return fail("NOT_FOUND", "Category not found.");
  return run(async (actorId) => {
    await moveCategory(getDb(), actorId, categoryId.data, direction);
    updateTag(EVENTS_TAG);
  });
}

// The image an admin looked at: its kind, what it's for, and its address, which must still match.
const imageSchema = z.object({ kind: z.enum(["banner", "logo"]), targetId: z.uuid(), url: z.url().max(500) });

async function afterImageDecision(decision: ImageDecision) {
  if (decision.publicChange) {
    updateTag(EVENTS_TAG);
    updateTag(organizerTag(decision.organizerSlug));
    if (decision.eventSlug) updateTag(eventTag(decision.eventSlug));
  }
  const config = cloudinaryConfig();
  if (config && decision.discard) await discardImages(config, [decision.discard], new Date());
}

export async function approveImageAction(raw: unknown): Promise<Result<null>> {
  const image = imageSchema.safeParse(raw);
  if (!image.success) return fail("NOT_FOUND", "Image not found.");
  const { kind, targetId, url } = image.data;
  return run(async (actorId) => afterImageDecision(await approveImage(getDb(), actorId, kind, targetId, url)));
}

export async function rejectImageAction(raw: unknown, rawNote: unknown): Promise<Result<null>> {
  const image = imageSchema.safeParse(raw);
  if (!image.success) return fail("NOT_FOUND", "Image not found.");
  const input = organizerNoteSchema.safeParse(rawNote);
  if (!input.success) return fail("VALIDATION_ERROR", "Tell the organizer why.", z.flattenError(input.error).fieldErrors);
  const { kind, targetId, url } = image.data;
  return run(async (actorId) => afterImageDecision(await rejectImage(getDb(), actorId, kind, targetId, url, input.data.note)));
}

// Verification shows as a badge on every public event page, which is cached.
async function decideVerificationAction(rawId: unknown, decision: Parameters<typeof decideVerification>[4]) {
  const verificationId = id(rawId);
  if (!verificationId.success) return fail("NOT_FOUND", "Verification not found.");
  return run(async (actorId) => {
    await decideVerification(getDb(), { send: sendEmail, appUrl: env().NEXT_PUBLIC_APP_URL }, actorId, verificationId.data, decision, new Date());
    updateTag(EVENTS_TAG);
  });
}

export async function approveVerificationAction(rawId: string): Promise<Result<null>> {
  return decideVerificationAction(rawId, { approved: true });
}

export async function rejectVerificationAction(rawId: unknown, raw: unknown): Promise<Result<null>> {
  const input = organizerNoteSchema.safeParse(raw);
  if (!input.success) return fail("VALIDATION_ERROR", "Tell the organizer why.", z.flattenError(input.error).fieldErrors);
  return decideVerificationAction(rawId, { approved: false, reason: input.data.note });
}
