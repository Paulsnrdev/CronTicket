"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { getDb } from "@/db";
import { readHoldCookie } from "@/features/reservations/hold-cookie";
import { env } from "@/lib/env";
import { createPaystack } from "@/lib/paystack";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { fail, toResult, type Result } from "@/lib/result";
import { getCurrentUser } from "@/server/session";

import { checkoutSchema } from "./schemas";
import { startCheckout } from "./service";

const field = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
};

// React resets a form after its action runs, so a failed submit hands back what was typed.
export type CheckoutState = { result: Result<null>; values: Record<string, string> };

// The checkout form. Creates the order and sends the buyer to Paystack's payment page.
export async function startCheckoutAction(_previous: CheckoutState | null, formData: FormData): Promise<CheckoutState> {
  const raw = {
    reservationId: field(formData, "reservationId"),
    buyerName: field(formData, "buyerName"),
    buyerEmail: field(formData, "buyerEmail"),
    buyerPhone: field(formData, "buyerPhone"),
    promoCode: field(formData, "promoCode"),
  };
  const values = Object.fromEntries(Object.entries(raw).filter((entry): entry is [string, string] => entry[1] !== undefined));
  const failed = (result: Result<null>) => ({ result, values });

  const parsed = checkoutSchema.safeParse(raw);
  if (!parsed.success) {
    return failed(fail("VALIDATION_ERROR", "Some fields need attention.", z.flattenError(parsed.error).fieldErrors));
  }
  // Only the browser holding the tickets can pay for them.
  if ((await readHoldCookie()) !== parsed.data.reservationId) {
    return failed(fail("NOT_FOUND", "Your ticket hold has ended. Choose your tickets again."));
  }
  if (!(await rateLimit("checkout-ip", await clientIp(), 10, "10 m"))) {
    return failed(fail("RATE_LIMITED", "Too many attempts. Wait a few minutes and try again."));
  }

  const user = await getCurrentUser();
  const { PAYSTACK_SECRET_KEY, BETTER_AUTH_SECRET, NEXT_PUBLIC_APP_URL } = env();
  let authorizationUrl: string;
  try {
    ({ authorizationUrl } = await startCheckout(
      getDb(),
      { paystack: createPaystack(PAYSTACK_SECRET_KEY), secret: BETTER_AUTH_SECRET, appUrl: NEXT_PUBLIC_APP_URL },
      { ...parsed.data, userId: user?.id ?? null },
      new Date(),
    ));
  } catch (error) {
    return failed(toResult(error));
  }
  redirect(authorizationUrl);
}
