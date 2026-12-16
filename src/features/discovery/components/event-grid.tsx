import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import type { EventCard as EventCardData } from "../data";
import { EventCard } from "./event-card";

// `leadsPage` when the grid is the first thing on the page: its first picture then loads first.
// `swipe` turns it into a sideways-scrolling row on phones, so a stack of sections stays short.
// Cards reveal as they scroll into view: picture first, then details (app/motion.css).
export function EventGrid({
  events,
  columns = 4,
  leadsPage = false,
  swipe = false,
}: {
  events: EventCardData[];
  columns?: 3 | 4;
  leadsPage?: boolean;
  swipe?: boolean;
}) {
  const grid = columns === 3 ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-3" : "grid gap-4 sm:grid-cols-2 lg:grid-cols-4";
  return (
    <ul
      className={cn(
        grid,
        swipe &&
          "-mx-4 flex snap-x snap-mandatory scroll-px-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:snap-none sm:overflow-visible sm:px-0 sm:pb-0",
      )}
    >
      {events.map((event, i) => (
        <li key={event.id} data-reveal="card" className={cn(swipe && "w-[80%] shrink-0 snap-start sm:w-auto")}>
          <EventCard event={event} priority={leadsPage && i === 0} />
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
  columns,
  swipe = false,
}: {
  title: string;
  description?: ReactNode;
  href?: string;
  events: EventCardData[];
  columns?: 3 | 4;
  swipe?: boolean;
}) {
  if (events.length === 0) return null;
  return (
    <section className="flex flex-col gap-4">
      <SectionHeading title={title} description={description} href={href} />
      <EventGrid events={events} columns={columns} swipe={swipe} />
    </section>
  );
}

export function SectionHeading({ title, description, href }: { title: string; description?: ReactNode; href?: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 data-reveal="mask" className="text-2xl font-bold">
          <span>{title}</span>
        </h2>
        {description && (
          <p data-reveal className="mt-1 text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {href && (
        <Link href={href} data-reveal="fade" className="group/link flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
          See all
          <ArrowRightIcon className="size-4 transition-transform duration-300 group-hover/link:translate-x-0.5" aria-hidden />
        </Link>
      )}
    </div>
  );
}

export function EventGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading events">
      <Skeleton className="h-8 w-56" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="flex flex-col gap-3">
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
