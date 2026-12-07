"use server";

import { getDb } from "@/db";
import { sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { fail, ok, toResult, type Result } from "@/lib/result";

import { newsletterSchema } from "./schemas";
import { subscribe } from "./service";

// A form action (previous state + FormData) so the homepage form needs no client-side validation
// library and still works before JavaScript loads. Validation happens here.
export async function subscribeAction(_previous: Result<null> | null, formData: FormData): Promise<Result<null>> {
  const parsed = newsletterSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) return fail("VALIDATION_ERROR", "Enter a valid email address.");

  // Per IP against bots, per address so nobody can flood someone else's inbox with confirmations.
  const email = parsed.data.email.toLowerCase();
  const allowed =
    (await rateLimit("newsletter-ip", await clientIp(), 5, "10 m")) &&
    (await rateLimit("newsletter-email", email, 3, "1 d"));
  if (!allowed) return fail("RATE_LIMITED", "Too many attempts. Try again later.");

  try {
    const { BETTER_AUTH_SECRET, NEXT_PUBLIC_APP_URL } = env();
    await subscribe(getDb(), email, { secret: BETTER_AUTH_SECRET, appUrl: NEXT_PUBLIC_APP_URL, sendEmail });
    return ok(null);
  } catch (error) {
    return toResult(error);
  }
}
