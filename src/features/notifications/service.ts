import { and, eq, isNull } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { logger } from "@/lib/logger";

const { notifications, users } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export type NotificationType = "order_paid" | "transfer_received" | "transfer_accepted" | "sales_milestone" | "payout_update" | "image_review" | "verification_update";

export type NewNotification = {
  type: NotificationType;
  title: string;
  body: string;
  // A path inside the site, never a full URL: opening a notification redirects to it.
  link: string | null;
};

// Adds an in-app notification, unless the user switched them off. Runs after the work it reports
// has committed, and never throws: a notification going missing mustn't undo a payment or transfer.
export async function notify(db: Db, userId: string, notification: NewNotification): Promise<void> {
  try {
    const [user] = await db.select({ prefs: users.notificationPrefs }).from(users).where(eq(users.id, userId));
    if (!user?.prefs.inApp) return;
    await db.insert(notifications).values({ userId, ...notification });
  } catch (error) {
    logger.error("Notification not saved", { userId, type: notification.type, error: String(error) });
  }
}

export async function markAllRead(db: Db, userId: string, now: Date): Promise<void> {
  await db
    .update(notifications)
    .set({ readAt: now })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
}

// Marks one of the user's notifications read and returns where it points, or null if it isn't theirs.
export async function openNotification(db: Db, userId: string, notificationId: string, now: Date) {
  const [notification] = await db
    .update(notifications)
    .set({ readAt: now })
    .where(and(eq(notifications.id, notificationId), eq(notifications.userId, userId)))
    .returning({ link: notifications.link });
  return notification ?? null;
}

// Only same-site paths: "//evil.com" and "/\evil.com" are other sites to a browser.
export const isSafeLink = (link: string) => /^\/(?![/\\])/.test(link);
