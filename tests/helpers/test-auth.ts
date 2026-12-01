import { eq } from "drizzle-orm";

import { users } from "@/db/schema";
import type { EmailMessage } from "@/lib/email/templates";
import { createAuth, type Auth } from "@/server/auth";

import type { TestDb } from "./test-db";

export const BASE_URL = "http://localhost:3000";

// Better Auth wired to a PGlite database, with outgoing email captured instead of sent.
export function createTestAuth(db: TestDb) {
  const outbox: EmailMessage[] = [];
  const auth = createAuth({
    db,
    baseURL: BASE_URL,
    secret: "test-secret-that-is-at-least-32-characters-long",
    sendEmail: async (message) => {
      outbox.push(message);
    },
    nextJs: false,
  });
  return { auth, outbox };
}

// The link in the most recent email sent to `to`.
export function lastLink(outbox: EmailMessage[], to: string): URL {
  const message = outbox.findLast((m) => m.to === to);
  const match = message?.text.match(/https?:\/\/\S+/);
  if (!match) throw new Error(`No link emailed to ${to}`);
  return new URL(match[0]);
}

// Signs in and returns request headers carrying the session cookie.
export async function signIn(auth: Auth, email: string, password: string): Promise<Headers> {
  const { headers } = await auth.api.signInEmail({ body: { email, password }, returnHeaders: true });
  const cookie = headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return new Headers({ cookie });
}

export async function createVerifiedUser(
  auth: Auth,
  db: TestDb,
  { email, password = "correct-horse-battery", role }: { email: string; password?: string; role?: "admin" },
) {
  await auth.api.signUpEmail({ body: { name: "Test User", email, password } });
  await db
    .update(users)
    .set({ emailVerified: true, ...(role ? { role } : {}) })
    .where(eq(users.email, email));
  const [user] = await db.select().from(users).where(eq(users.email, email));
  return { user, headers: await signIn(auth, email, password) };
}
