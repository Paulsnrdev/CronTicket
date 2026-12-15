import { CalendarPlusIcon, ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { EventStatusBadge } from "@/features/events/components/status-badge";
import { listOrganizerEvents } from "@/features/events/queries";
import { requireOrganizer } from "@/features/organizers/queries";
import { formatEventRange } from "@/lib/dates";

export const metadata: Metadata = { title: "Your events" };

export default function EventsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Events />
    </Suspense>
  );
}

async function Events() {
  const { organizer } = await requireOrganizer();
  const events = await listOrganizerEvents(getDb(), organizer.id);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Your events"
        description="Drafts, events in review, live events and past ones."
        actions={
          <Button asChild>
            <Link href="/organizer/events/new">
              <CalendarPlusIcon aria-hidden />
              New event
            </Link>
          </Button>
        }
      />

      {events.length === 0 ? (
        <EmptyState icon={CalendarPlusIcon} title="No events yet">
          Create your first event. It stays a private draft until you add tickets and submit it for review.
        </EmptyState>
      ) : (
        <ul className="flex flex-col divide-y rounded-xl border bg-card overflow-hidden">
          {events.map((event) => (
            <li key={event.id}>
              <Link href={`/organizer/events/${event.id}`} className="flex items-center gap-4 px-4 py-4 hover:bg-muted/50">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{event.title}</span>
                    <EventStatusBadge status={event.status} />
                  </div>
                  <span className="text-sm text-muted-foreground">
                    {formatEventRange(event.startsAt, event.endsAt, event.timezone)} ·{" "}
                    {event.format === "online" ? "Online" : event.city}
                  </span>
                  {event.capacity > 0 && (
                    <span className="mt-1 flex max-w-xs items-center gap-3 text-xs text-muted-foreground">
                      <span className="h-1 flex-1 overflow-hidden rounded-full bg-foreground/10" aria-hidden>
                        <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (event.sold / event.capacity) * 100)}%` }} />
                      </span>
                      <span className="tabular-nums">
                        {event.sold.toLocaleString("en-NG")} of {event.capacity.toLocaleString("en-NG")} sold
                      </span>
                    </span>
                  )}
                </div>
                <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
