"use server";

import { redirect } from "next/navigation";

import { getDb } from "@/db";
import { paymentDeps } from "@/features/payments/deps";
import { readHoldCookie } from "@/features/reservations/hold-cookie";
import { env } from "@/lib/env";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { fail, toResult, type Result } from "@/lib/result";
import { getCurrentUser } from "@/server/session";

import { readCheckoutForm } from "./form";
import { startCheckout } from "./service";

// React resets a form after its action runs, so a failed submit hands back what was typed.
export type CheckoutState = { result: Result<null>; values: Record<string, string> };

// The checkout form. Creates the order and sends the buyer to Paystack's payment page (or, for
// free tickets, straight to the confirmation).
export async function startCheckoutAction(_previous: CheckoutState | null, formData: FormData): Promise<CheckoutState> {
  const { values, input } = readCheckoutForm(formData);
  const failed = (result: Result<null>) => ({ result, values });

  if (!input.ok) return failed(input);
  // Only the browser holding the tickets can pay for them.
  if ((await readHoldCookie()) !== input.data.reservationId) {
    return failed(fail("NOT_FOUND", "Your ticket hold has ended. Choose your tickets again."));
  }
  if (!(await rateLimit("checkout-ip", await clientIp(), 10, "10 m"))) {
    return failed(fail("RATE_LIMITED", "Too many attempts. Wait a few minutes and try again."));
  }

  const user = await getCurrentUser();
  const { BETTER_AUTH_SECRET, NEXT_PUBLIC_APP_URL } = env();
  let redirectUrl: string;
  try {
    ({ redirectUrl } = await startCheckout(
      getDb(),
      { ...paymentDeps(), secret: BETTER_AUTH_SECRET, appUrl: NEXT_PUBLIC_APP_URL },
      { ...input.data, userId: user?.id ?? null },
      new Date(),
    ));
  } catch (error) {
    return failed(toResult(error));
  }
  redirect(redirectUrl);
}
