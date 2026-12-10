"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getDb } from "@/db";
import { sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { fail, ok, toResult, type Result } from "@/lib/result";
import { getCurrentUser } from "@/server/session";

import { startTransferSchema, transferTokenSchema } from "./schemas";
import { acceptTransfer, cancelTransfer, startTransfer } from "./service";

export type TransferFormState = { result: Result<null>; toEmail: string } | null;

export async function startTransferAction(_previous: TransferFormState, formData: FormData): Promise<TransferFormState> {
  const toEmail = String(formData.get("toEmail") ?? "");
  const user = await getCurrentUser();
  if (!user) return { result: fail("UNAUTHENTICATED", "Sign in to transfer tickets."), toEmail };

  const parsed = startTransferSchema.safeParse({ ticketId: formData.get("ticketId"), toEmail });
  if (!parsed.success) {
    return { result: fail("VALIDATION_ERROR", "Check the email address.", z.flattenError(parsed.error).fieldErrors), toEmail };
  }
  // Each transfer sends an email to an address the user typed: keep that from becoming a spam relay.
  if (!(await rateLimit("transfer-start", user.id, 10, "1 h"))) {
    return { result: fail("RATE_LIMITED", "Too many transfers. Try again in an hour."), toEmail };
  }

  try {
    await startTransfer(getDb(), { send: sendEmail, appUrl: env().NEXT_PUBLIC_APP_URL }, { userId: user.id, ...parsed.data }, new Date());
  } catch (error) {
    return { result: toResult(error), toEmail };
  }
  refresh();
  return { result: ok(null), toEmail: "" };
}

export async function cancelTransferAction(transferId: string): Promise<Result<null>> {
  const user = await getCurrentUser();
  if (!user) return fail("UNAUTHENTICATED", "Sign in to continue.");
  const id = z.uuid().safeParse(transferId);
  if (!id.success) return fail("NOT_FOUND", "Transfer not found.");

  try {
    await cancelTransfer(getDb(), { userId: user.id, transferId: id.data });
  } catch (error) {
    return toResult(error);
  }
  refresh();
  return ok(null);
}

export async function acceptTransferAction(token: string): Promise<Result<null>> {
  const user = await getCurrentUser();
  if (!user) return fail("UNAUTHENTICATED", "Sign in to accept this ticket.");
  const parsed = transferTokenSchema.safeParse(token);
  if (!parsed.success) return fail("NOT_FOUND", "This transfer link isn't valid.");
  if (!(await rateLimit("transfer-accept", user.id, 20, "10 m"))) {
    return fail("RATE_LIMITED", "Too many attempts. Wait a few minutes and try again.");
  }

  let ticketId: string;
  try {
    ({ ticketId } = await acceptTransfer(getDb(), { userId: user.id, token: parsed.data }, new Date()));
  } catch (error) {
    return toResult(error);
  }
  redirect(`/account/tickets/${ticketId}?received=1`);
}
