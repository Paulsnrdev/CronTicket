import { eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { z } from "zod";

import * as schema from "@/db/schema";

import type { preferencesSchema, profileSchema } from "./schemas";

const { users } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export async function updateProfile(db: Db, userId: string, input: z.output<typeof profileSchema>) {
  await db.update(users).set({ name: input.name, phone: input.phone }).where(eq(users.id, userId));
}

export async function updatePreferences(db: Db, userId: string, input: z.output<typeof preferencesSchema>) {
  await db
    .update(users)
    .set({ notificationPrefs: { email: { reminders: input.reminders, marketing: input.marketing }, inApp: input.inApp } })
    .where(eq(users.id, userId));
}
