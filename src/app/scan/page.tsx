import { ChevronRightIcon, ScanLineIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SiteHeader } from "@/components/shared/site-header";
import { StatusBadge } from "@/components/shared/status-badge";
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
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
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
      <PageHeader eyebrow="At the door" title="Scan tickets" description="Events you organize or have been invited to scan for." />
      {events.length === 0 ? (
        <EmptyState icon={ScanLineIcon} title="No events to scan yet">
          If an organizer invited you, open the link in their email to join their door team.
        </EmptyState>
      ) : (
        <ul className="flex flex-col divide-y rounded-xl border bg-card overflow-hidden">
          {events.map((event) => (
            <li key={event.id}>
              <Link href={`/scan/${event.id}`} className="flex items-center justify-between gap-3 p-4 hover:bg-muted">
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="font-semibold">{event.title}</span>
                  <span className="text-sm text-muted-foreground">{formatEventRange(event.startsAt, event.endsAt, event.timezone)}</span>
                  <StatusBadge tone={event.isOrganizer ? "primary" : "neutral"} className="self-start">{event.isOrganizer ? "Your event" : "Scanner"}</StatusBadge>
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
