import { CalendarPlusIcon, ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold">Your events</h1>
        <Button asChild>
          <Link href="/organizer/events/new">
            <CalendarPlusIcon aria-hidden />
            New event
          </Link>
        </Button>
      </div>

      {events.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-12 text-center">
          <p className="font-medium">No events yet</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Create your first event. It stays a private draft until you add tickets and submit it for review.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col divide-y rounded-xl border">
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
                    <span className="text-sm text-muted-foreground">
                      {event.sold.toLocaleString("en-NG")} of {event.capacity.toLocaleString("en-NG")} sold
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
