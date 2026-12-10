import { and, desc, eq, gt } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";

const { accounts, sessions, users } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Everything the settings page shows, for the signed-in user only.
export async function getAccountSettings(db: Db, userId: string, now: Date) {
  const [[user], [password], devices] = await Promise.all([
    db
      .select({ name: users.name, email: users.email, phone: users.phone, notificationPrefs: users.notificationPrefs })
      .from(users)
      .where(eq(users.id, userId)),
    // Accounts made with Google have no password to change.
    db
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.userId, userId), eq(accounts.providerId, "credential"))),
    db
      .select({ id: sessions.id, createdAt: sessions.createdAt, lastSeenAt: sessions.updatedAt, ipAddress: sessions.ipAddress, userAgent: sessions.userAgent })
      .from(sessions)
      .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, now)))
      .orderBy(desc(sessions.updatedAt))
      .limit(20),
  ]);
  return { ...user, hasPassword: Boolean(password), devices };
}

// Prefills checkout; the session doesn't carry the phone number.
export async function getSavedPhone(db: Db, userId: string): Promise<string | null> {
  const [user] = await db.select({ phone: users.phone }).from(users).where(eq(users.id, userId));
  return user?.phone ?? null;
}

// Order matters: Edge, Opera and Samsung also claim to be Chrome, and Chrome claims to be Safari.
const BROWSERS: [RegExp, string][] = [
  [/Edg\//, "Edge"],
  [/OPR\/|Opera/, "Opera"],
  [/SamsungBrowser/, "Samsung Internet"],
  [/Chrome\/|CriOS/, "Chrome"],
  [/Firefox\/|FxiOS/, "Firefox"],
  [/Safari\//, "Safari"],
];
// Android user agents also say Linux; iPads and iPhones also say Mac OS X.
const SYSTEMS: [RegExp, string][] = [
  [/Android/, "Android"],
  [/iPhone|iPad/, "iOS"],
  [/Windows/, "Windows"],
  [/Mac OS X/, "macOS"],
  [/Linux/, "Linux"],
];

// "Chrome on Android" from a user agent: enough for someone to recognise their own devices.
export function describeDevice(userAgent: string | null): string {
  if (!userAgent) return "Unknown device";
  const browser = BROWSERS.find(([pattern]) => pattern.test(userAgent))?.[1] ?? "A browser";
  const system = SYSTEMS.find(([pattern]) => pattern.test(userAgent))?.[1];
  return system ? `${browser} on ${system}` : browser;
}
