"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getDb } from "@/db";
import { getCurrentUser } from "@/server/session";

import { isSafeLink, markAllRead, openNotification } from "./service";

export async function markAllReadAction(): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  await markAllRead(getDb(), user.id, new Date());
  refresh();
}

export async function openNotificationAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const parsed = z.uuid().safeParse(formData.get("notificationId"));
  if (!parsed.success) redirect("/account/notifications");

  const notification = await openNotification(getDb(), user.id, parsed.data, new Date());
  // The redirect is a client-side navigation that keeps the account layout and header as they
  // were, so without this the unread count still includes the notification just opened.
  refresh();
  // Links are written by our own code, but checked anyway so this can never become an open redirect.
  redirect(notification?.link && isSafeLink(notification.link) ? notification.link : "/account/notifications");
}
