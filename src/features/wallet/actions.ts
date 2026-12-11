"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { getDb } from "@/db";
import { currentOrganizer } from "@/features/organizers/current";
import { sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { createPaystackBanks } from "@/lib/paystack";
import { rateLimit } from "@/lib/rate-limit";
import { fail, ok, toResult, type Result } from "@/lib/result";

import { addPayoutAccount, checkAccount, removeAccount, setDefaultAccount } from "./accounts";
import { cancelPayout, requestPayout } from "./payouts";
import { accountSchema, payoutRequestSchema } from "./schemas";

const banks = () => createPaystackBanks(env().PAYSTACK_SECRET_KEY);
const invalid = (error: z.ZodError) => fail("VALIDATION_ERROR", "Some fields need attention.", z.flattenError(error).fieldErrors);

// Looks up the account holder's name so the organizer can confirm it before saving.
export async function checkAccountAction(raw: unknown): Promise<Result<{ bankName: string; accountName: string }>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const parsed = accountSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  // Each lookup costs a Paystack call, and repeated lookups could fish for account names.
  if (!(await rateLimit("account-check", organizer.user.id, 10, "10 m"))) {
    return fail("RATE_LIMITED", "Too many account checks. Wait a few minutes and try again.");
  }
  try {
    return ok(await checkAccount(banks(), parsed.data));
  } catch (error) {
    return toResult(error);
  }
}

export async function addPayoutAccountAction(raw: unknown): Promise<Result<null>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const parsed = accountSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  if (!(await rateLimit("account-add", organizer.user.id, 5, "1 h"))) {
    return fail("RATE_LIMITED", "You've added several accounts in the last hour. Try again later.");
  }
  try {
    await addPayoutAccount(getDb(), { banks: banks(), send: sendEmail, appUrl: env().NEXT_PUBLIC_APP_URL }, organizer.user, organizer.organizerId, parsed.data);
    return ok(null);
  } catch (error) {
    return toResult(error);
  }
}

export async function setDefaultAccountAction(accountId: unknown): Promise<Result<null>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const id = z.uuid().safeParse(accountId);
  if (!id.success) return fail("NOT_FOUND", "Account not found.");
  try {
    await setDefaultAccount(getDb(), organizer.organizerId, id.data);
  } catch (error) {
    return toResult(error);
  }
  refresh();
  return ok(null);
}

export async function removeAccountAction(accountId: unknown): Promise<Result<null>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const id = z.uuid().safeParse(accountId);
  if (!id.success) return fail("NOT_FOUND", "Account not found.");
  try {
    await removeAccount(getDb(), organizer.user.id, organizer.organizerId, id.data);
  } catch (error) {
    return toResult(error);
  }
  refresh();
  return ok(null);
}

export async function requestPayoutAction(raw: unknown): Promise<Result<{ reference: string }>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const parsed = payoutRequestSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  if (!(await rateLimit("payout-request", organizer.user.id, 10, "1 h"))) {
    return fail("RATE_LIMITED", "Too many payout requests in the last hour. Try again later.");
  }
  try {
    const payout = await requestPayout(getDb(), organizer.user, organizer.organizerId, parsed.data, new Date());
    refresh();
    return ok({ reference: payout.reference });
  } catch (error) {
    return toResult(error);
  }
}

export async function cancelPayoutAction(payoutId: unknown): Promise<Result<null>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const id = z.uuid().safeParse(payoutId);
  if (!id.success) return fail("NOT_FOUND", "Payout not found.");
  try {
    await cancelPayout(getDb(), organizer.user.id, organizer.organizerId, id.data);
  } catch (error) {
    return toResult(error);
  }
  refresh();
  return ok(null);
}
