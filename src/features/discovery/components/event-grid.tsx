import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import type { EventCard as EventCardData } from "../data";
import { EventCard } from "./event-card";

// `leadsPage` when the grid is the first thing on the page: its first picture then loads first.
export function EventGrid({ events, columns = 4, leadsPage = false }: { events: EventCardData[]; columns?: 3 | 4; leadsPage?: boolean }) {
  return (
    <ul
      className={cn(
        "grid gap-x-5 gap-y-10 sm:grid-cols-2",
        columns === 3 ? "xl:grid-cols-3" : "lg:grid-cols-3 xl:grid-cols-4",
      )}
    >
      {events.map((event, i) => (
        <li key={event.id}>
          <EventCard event={event} priority={leadsPage && i === 0} />
        </li>
      ))}
    </ul>
  );
}

// A horizontal, swipeable row on phones that becomes a grid from tablet width.
export function EventRail({ events }: { events: EventCardData[] }) {
  return (
    <ul className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:snap-none sm:grid-cols-2 sm:gap-y-10 sm:overflow-visible sm:px-0 lg:grid-cols-4">
      {events.map((event) => (
        <li key={event.id} className="w-[78%] shrink-0 snap-start sm:w-auto">
          <EventCard event={event} />
        </li>
      ))}
    </ul>
  );
}

// A titled homepage-style section. Renders nothing when there are no events, so empty
// sections (e.g. no trending data yet) simply don't appear.
export function EventSection({
  title,
  description,
  href,
  events,
}: {
  title: string;
  description?: ReactNode;
  href?: string;
  events: EventCardData[];
}) {
  if (events.length === 0) return null;
  return (
    <section className="flex flex-col gap-8">
      <SectionHeading title={title} description={description} href={href} />
      <EventRail events={events} />
    </section>
  );
}

// Editorial section title: display serif, a short standfirst, and a "See all" link on the right.
export function SectionHeading({
  title,
  description,
  href,
  linkLabel = "See all",
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  href?: string;
  linkLabel?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-t border-foreground/80 pt-5", className)}>
      <div className="flex max-w-2xl flex-col gap-2">
        <h2 className="display text-4xl sm:text-5xl">{title}</h2>
        {description && <p className="text-pretty text-muted-foreground">{description}</p>}
      </div>
      {href && (
        <Link href={href} className="group/link flex items-center gap-1.5 text-sm font-medium hover:text-primary">
          {linkLabel}
          <ArrowRightIcon className="size-4 transition-transform group-hover/link:translate-x-0.5" aria-hidden />
        </Link>
      )}
    </div>
  );
}

export function EventGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-8" aria-busy="true" aria-label="Loading events">
      <div className="flex flex-col gap-3 border-t border-foreground/10 pt-5">
        <Skeleton className="h-10 w-64" />
      </div>
      <div className="grid gap-x-5 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className={cn("flex flex-col gap-3", i > 0 && "hidden sm:flex")}>
            <Skeleton className="aspect-video w-full" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-5 w-4/5" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ))}
      </div>
    </div>
  );
}
