import { createHmac, timingSafeEqual } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { newsletterConfirmMessage, type EmailMessage } from "@/lib/email/templates";

const { newsletterSubscribers } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

type Deps = { secret: string; appUrl: string; sendEmail: (message: EmailMessage) => Promise<void> };

// The confirm link carries an HMAC of the email, so no token table is needed. The purpose prefix
// keeps it from ever matching a signature made with the same secret for something else.
export function confirmToken(email: string, secret: string): string {
  return createHmac("sha256", secret).update(`newsletter-confirm:${email}`).digest("base64url");
}

function tokenMatches(email: string, token: string, secret: string): boolean {
  const expected = Buffer.from(confirmToken(email, secret));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

// Double opt-in: nobody is subscribed until they click the link we email them. The caller always
// shows the same "check your inbox" reply, so the form can't reveal who is subscribed.
export async function subscribe(db: Db, rawEmail: string, deps: Deps): Promise<void> {
  const email = rawEmail.trim().toLowerCase();
  await db.insert(newsletterSubscribers).values({ email }).onConflictDoNothing({ target: newsletterSubscribers.email });

  const [subscriber] = await db
    .select({ confirmedAt: newsletterSubscribers.confirmedAt })
    .from(newsletterSubscribers)
    .where(eq(newsletterSubscribers.email, email));
  if (subscriber?.confirmedAt) return;

  const url = new URL("/api/newsletter/confirm", deps.appUrl);
  url.searchParams.set("email", email);
  url.searchParams.set("token", confirmToken(email, deps.secret));
  await deps.sendEmail(newsletterConfirmMessage(email, url.toString()));
}

// True when the link is genuine (clicking it twice is fine).
export async function confirmSubscription(db: Db, email: string, token: string, secret: string): Promise<boolean> {
  if (!tokenMatches(email, token, secret)) return false;
  const confirmed = await db
    .update(newsletterSubscribers)
    .set({ confirmedAt: sql`coalesce(${newsletterSubscribers.confirmedAt}, now())` })
    .where(eq(newsletterSubscribers.email, email))
    .returning({ id: newsletterSubscribers.id });
  return confirmed.length > 0;
}
