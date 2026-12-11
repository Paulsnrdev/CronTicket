"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { getDb } from "@/db";
import { currentOrganizer } from "@/features/organizers/current";
import { paymentDeps } from "@/features/payments/deps";
import { adjustAvailable } from "@/features/reservations/inventory";
import { env } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { getRedis } from "@/lib/redis";
import { fail, ok, toResult, type Result } from "@/lib/result";

import { issueComplimentaryTickets } from "./complimentary";
import { complimentarySchema } from "./schemas";

export async function issueComplimentaryAction(eventId: unknown, raw: unknown): Promise<Result<{ reference: string }>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const id = z.uuid().safeParse(eventId);
  if (!id.success) return fail("NOT_FOUND", "Event not found.");
  const parsed = complimentarySchema.safeParse(raw);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Some fields need attention.", z.flattenError(parsed.error).fieldErrors);
  // Each one emails someone, so it's capped like any other way of sending mail.
  if (!(await rateLimit("complimentary", organizer.user.id, 30, "1 h"))) {
    return fail("RATE_LIMITED", "You've sent a lot of complimentary tickets in the last hour. Try again later.");
  }

  try {
    const deps = {
      adjust: (eventId: string, tierId: string, delta: number) => adjustAvailable(getRedis(), eventId, tierId, delta),
      orderSecret: env().BETTER_AUTH_SECRET,
    };
    const issued = await issueComplimentaryTickets(getDb(), deps, organizer.user.id, organizer.organizerId, id.data, parsed.data, new Date());
    paymentDeps().orderPaid(issued.orderId);
    refresh();
    return ok({ reference: issued.reference });
  } catch (error) {
    return toResult(error);
  }
}
