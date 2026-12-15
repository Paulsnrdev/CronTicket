import { ChevronRightIcon, ScanLineIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { SiteHeader } from "@/components/shared/site-header";
import { PageSkeleton } from "@/components/shared/skeletons";
import { getDb } from "@/db";
import { listScannableEvents } from "@/features/scanner/check-in";
import { formatEventRange } from "@/lib/dates";
import { getCurrentUser } from "@/server/session";

export const metadata: Metadata = { title: "Scan tickets", robots: { index: false } };

export default function ScanPage() {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-6">
        <Suspense fallback={<PageSkeleton />}>
          <Events />
        </Suspense>
      </main>
    </div>
  );
}

async function Events() {
  const user = await getCurrentUser();
  if (!user) return null;
  const events = await listScannableEvents(getDb(), user.id, new Date());

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-bold">Scan tickets</h1>
        <p className="mt-1 text-sm text-muted-foreground">Events you organize or have been invited to scan for.</p>
      </div>
      {events.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-8 text-center">
          <ScanLineIcon className="size-8 text-muted-foreground" aria-hidden />
          <p className="text-sm text-muted-foreground">
            No events to scan yet. If an organizer invited you, open the link in their email to join their door team.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col divide-y rounded-xl border">
          {events.map((event) => (
            <li key={event.id}>
              <Link href={`/scan/${event.id}`} className="flex items-center justify-between gap-3 p-4 hover:bg-muted">
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium">{event.title}</span>
                  <span className="text-sm text-muted-foreground">
                    {formatEventRange(event.startsAt, event.endsAt, event.timezone)} · {event.isOrganizer ? "Your event" : "Scanner"}
                  </span>
                </span>
                <ChevronRightIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
