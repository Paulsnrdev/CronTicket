"use server";

import { redirect } from "next/navigation";

import { getDb } from "@/db";
import { readCheckoutForm } from "@/features/checkout/form";
import { startCheckout } from "@/features/checkout/service";
import { orderAccessKey } from "@/features/orders/access";
import { paymentDeps } from "@/features/payments/deps";
import { holdTickets } from "@/features/reservations/hold";
import { getReservation } from "@/features/reservations/queries";
import { releaseReservation } from "@/features/reservations/service";
import { env } from "@/lib/env";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { getRedis } from "@/lib/redis";
import { fail, ok, toResult, type Result } from "@/lib/result";

import { embedHoldKey, embedHoldKeyMatches } from "./hold-key";
import { embedUrl, readTheme, type EmbedTheme } from "./theme";

// The embed is always a guest checkout: it can't see a CronTicket session from inside another
// site's frame, so no action here reads one.

export async function reserveEmbedAction(theme: EmbedTheme, _previous: Result<null> | null, formData: FormData): Promise<Result<null>> {
  const held = await holdTickets(formData, null);
  if (!held.ok) return held;
  const { reservationId } = held.data;
  const reservation = await getReservation(getDb(), reservationId);
  if (!reservation) return fail("NOT_FOUND", "Your ticket hold has ended. Choose your tickets again.");

  const key = embedHoldKey(reservationId, env().BETTER_AUTH_SECRET);
  redirect(embedUrl(`/embed/${reservation.eventSlug}/checkout/${reservationId}`, readTheme(theme), { key }));
}

export async function releaseEmbedAction(reservationId: string, key: string, theme: EmbedTheme): Promise<void> {
  if (!embedHoldKeyMatches(reservationId, key, env().BETTER_AUTH_SECRET)) return;
  const db = getDb();
  const reservation = await getReservation(db, reservationId);
  if (!reservation) return;
  await releaseReservation(db, getRedis(), reservationId);
  redirect(embedUrl(`/embed/${reservation.eventSlug}`, readTheme(theme)));
}

// Where the embed goes next: Paystack's page (opened in a new tab, since a payment page doesn't
// belong inside someone else's site), or nowhere for a free order. The order's own link key lets
// the embed check whether it's paid.
export type StartedOrder = { reference: string; key: string; paymentUrl: string | null };
export type EmbedCheckoutState = { result: Result<StartedOrder>; values: Record<string, string> };

export async function startEmbedCheckoutAction(_previous: EmbedCheckoutState | null, formData: FormData): Promise<EmbedCheckoutState> {
  const { values, input } = readCheckoutForm(formData);
  const failed = (result: Result<never>) => ({ result, values });

  if (!input.ok) return failed(input);
  const key = formData.get("key");
  const { BETTER_AUTH_SECRET, NEXT_PUBLIC_APP_URL } = env();
  if (typeof key !== "string" || !embedHoldKeyMatches(input.data.reservationId, key, BETTER_AUTH_SECRET)) {
    return failed(fail("NOT_FOUND", "Your ticket hold has ended. Choose your tickets again."));
  }
  if (!(await rateLimit("checkout-ip", await clientIp(), 10, "10 m"))) {
    return failed(fail("RATE_LIMITED", "Too many attempts. Wait a few minutes and try again."));
  }

  try {
    const started = await startCheckout(
      getDb(),
      { ...paymentDeps(), secret: BETTER_AUTH_SECRET, appUrl: NEXT_PUBLIC_APP_URL },
      { ...input.data, userId: null },
      new Date(),
    );
    return {
      result: ok({
        reference: started.orderReference,
        key: orderAccessKey(started.orderReference, BETTER_AUTH_SECRET),
        paymentUrl: started.free ? null : started.redirectUrl,
      }),
      values,
    };
  } catch (error) {
    return failed(toResult(error));
  }
}
