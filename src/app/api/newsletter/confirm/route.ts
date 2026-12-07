import { NextResponse, type NextRequest } from "next/server";

import { getDb } from "@/db";
import { confirmSubscription } from "@/features/newsletter/service";
import { env } from "@/lib/env";

// The link in the confirmation email. Redirects to a page that says whether it worked.
export async function GET(request: NextRequest) {
  const email = request.nextUrl.searchParams.get("email") ?? "";
  const token = request.nextUrl.searchParams.get("token") ?? "";

  const confirmed =
    email.length <= 254 && token.length <= 100 && (await confirmSubscription(getDb(), email, token, env().BETTER_AUTH_SECRET));

  return NextResponse.redirect(new URL(`/newsletter?status=${confirmed ? "confirmed" : "invalid"}`, request.url), 303);
}
