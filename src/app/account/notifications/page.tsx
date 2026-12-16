import { BellIcon, ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { markAllReadAction, openNotificationAction } from "@/features/notifications/actions";
import { listNotifications } from "@/features/notifications/queries";
import { formatDate, formatTime } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Notifications" };

const TIME_ZONE = "Africa/Lagos";

export default function NotificationsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Notifications />
    </Suspense>
  );
}

async function Notifications() {
  const user = await requireArea("account");
  const items = await listNotifications(getDb(), user.id);
  const unread = items.filter((item) => !item.readAt).length;

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold">Notifications</h1>
        {unread > 0 && (
          <form action={markAllReadAction}>
            <Button type="submit" variant="outline" size="sm">
              Mark all as read
            </Button>
          </form>
        )}
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-card px-6 py-12 text-center ring-1 ring-foreground/10">
          <BellIcon className="size-8 text-muted-foreground" aria-hidden />
          <p className="font-medium">No notifications yet</p>
          <p className="text-sm text-muted-foreground">
            We&apos;ll let you know here when your tickets are ready or someone sends you one. Choose what you get in{" "}
            <Link href="/account/settings" className="font-medium text-foreground underline underline-offset-4">
              Settings
            </Link>
            .
          </p>
        </div>
      ) : (
        <ul className="flex flex-col divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
          {items.map((item) => {
            const content = (
              <>
                <span
                  className={cn("mt-1.5 size-2 shrink-0 rounded-full", item.readAt ? "bg-transparent" : "bg-primary")}
                  aria-hidden
                />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className={cn("text-sm", item.readAt ? "font-medium" : "font-semibold")}>
                    {item.title}
                    {!item.readAt && <span className="sr-only"> (unread)</span>}
                  </span>
                  <span className="text-sm text-muted-foreground">{item.body}</span>
                  <span className="text-xs text-muted-foreground">
                    {formatDate(item.createdAt, TIME_ZONE)}, {formatTime(item.createdAt, TIME_ZONE)}
                  </span>
                </span>
              </>
            );
            return (
              <li key={item.id}>
                {item.link ? (
                  // A form, not a link: opening it also marks it read.
                  <form action={openNotificationAction}>
                    <input type="hidden" name="notificationId" value={item.id} />
                    <button type="submit" className="flex w-full items-start gap-3 px-4 py-4 text-left hover:bg-muted/50">
                      {content}
                      <ChevronRightIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </button>
                  </form>
                ) : (
                  <div className="flex items-start gap-3 px-4 py-4">{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
