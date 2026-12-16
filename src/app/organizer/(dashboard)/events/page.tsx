import { CalendarPlusIcon, ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";

import { DateTile } from "@/components/shared/date-tile";
import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { SoldBar } from "@/features/events/components/sold-bar";
import { EventStatusBadge } from "@/features/events/components/status-badge";
import { listOrganizerEvents } from "@/features/events/queries";
import { requireOrganizer } from "@/features/organizers/queries";
import { formatEventRange } from "@/lib/dates";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Your events" };

type OrganizerEvent = Awaited<ReturnType<typeof listOrganizerEvents>>[number];

// Drafts are what still needs work before review; upcoming and past are everything else, by date.
const FILTERS = {
  all: { label: "All", match: () => true },
  upcoming: { label: "Upcoming", match: (event: OrganizerEvent, now: Date) => !isDraft(event) && event.endsAt >= now },
  drafts: { label: "Drafts", match: (event: OrganizerEvent) => isDraft(event) },
  past: { label: "Past", match: (event: OrganizerEvent, now: Date) => !isDraft(event) && event.endsAt < now },
} as const;

const filterSchema = z.enum(["all", "upcoming", "drafts", "past"]).catch("all");

function isDraft(event: OrganizerEvent) {
  return event.status === "draft" || event.status === "rejected";
}

export default function EventsPage(props: PageProps<"/organizer/events">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Events searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Events({ searchParams }: Pick<PageProps<"/organizer/events">, "searchParams">) {
  const { organizer } = await requireOrganizer();
  const show = filterSchema.parse((await searchParams).show);
  const events = await listOrganizerEvents(getDb(), organizer.id);
  const now = new Date();
  const shown = events.filter((event) => FILTERS[show].match(event, now));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold">Your events</h1>
        <Button asChild className="lg:hidden">
          <Link href="/organizer/events/new">
            <CalendarPlusIcon aria-hidden />
            New event
          </Link>
        </Button>
      </div>

      {events.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-12 text-center">
          <p className="font-medium">No events yet</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Create your first event. It stays a private draft until you add tickets and submit it for review.
          </p>
        </div>
      ) : (
        <>
          <nav aria-label="Show events" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <ul className="flex gap-2">
              {(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map((key) => {
                const count = events.filter((event) => FILTERS[key].match(event, now)).length;
                return (
                  <li key={key}>
                    <Link
                      href={key === "all" ? "/organizer/events" : `/organizer/events?show=${key}`}
                      aria-current={show === key ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap ring-1",
                        show === key ? "bg-foreground text-background ring-foreground" : "bg-card ring-foreground/10 hover:bg-muted",
                      )}
                    >
                      {FILTERS[key].label}
                      <span className={cn("tabular-nums", show === key ? "text-background/70" : "text-muted-foreground")}>{count}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          {shown.length === 0 ? (
            <p className="rounded-2xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">
              No {FILTERS[show].label.toLowerCase()} events.
            </p>
          ) : (
            <ul className="flex flex-col divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
              {shown.map((event) => (
                <li key={event.id}>
                  <Link href={`/organizer/events/${event.id}`} className="flex items-center gap-4 px-4 py-4 hover:bg-muted/50 sm:px-5">
                    <DateTile date={event.startsAt} timeZone={event.timezone} />
                    <div className="flex min-w-0 flex-1 flex-col gap-2 md:flex-row md:items-center md:gap-6">
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{event.title}</span>
                          <EventStatusBadge status={event.status} endsAt={event.endsAt} />
                        </span>
                        <span className="text-sm text-muted-foreground">
                          {formatEventRange(event.startsAt, event.endsAt, event.timezone)} · {event.format === "online" ? "Online" : event.city}
                        </span>
                      </div>
                      {event.capacity > 0 ? (
                        <SoldBar sold={event.sold} capacity={event.capacity} className="md:w-44 md:shrink-0" />
                      ) : (
                        <span className="text-xs text-muted-foreground md:w-44 md:shrink-0">No tickets yet</span>
                      )}
                    </div>
                    <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
