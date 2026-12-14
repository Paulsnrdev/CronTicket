"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { getDb } from "@/db";
import { orderLinkSchema } from "@/features/orders/schemas";
import { fail, ok, toResult, type Result } from "@/lib/result";

import { refundRequestSchema } from "./schemas";
import { requestRefund } from "./service";

// From the buyer's order page. The order link's key is the proof of ownership, as for viewing it.
export async function requestRefundAction(rawReference: unknown, rawKey: unknown, raw: unknown): Promise<Result<null>> {
  const link = orderLinkSchema.safeParse({ reference: rawReference, key: rawKey });
  if (!link.success) return fail("NOT_FOUND", "Order not found.");
  const input = refundRequestSchema.safeParse(raw);
  if (!input.success) return fail("VALIDATION_ERROR", "Tell us why.", z.flattenError(input.error).fieldErrors);
  try {
    await requestRefund(getDb(), link.data, input.data.note, new Date());
  } catch (error) {
    return toResult(error);
  }
  refresh();
  return ok(null);
}
