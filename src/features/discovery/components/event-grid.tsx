import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Skeleton } from "@/components/ui/skeleton";

import type { EventCard as EventCardData } from "../data";
import { EventCard } from "./event-card";

// `leadsPage` when the grid is the first thing on the page: its first picture then loads first.
export function EventGrid({ events, columns = 4, leadsPage = false }: { events: EventCardData[]; columns?: 3 | 4; leadsPage?: boolean }) {
  return (
    <ul className={columns === 3 ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-3" : "grid gap-4 sm:grid-cols-2 lg:grid-cols-4"}>
      {events.map((event, i) => (
        <li key={event.id}>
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
}: {
  title: string;
  description?: ReactNode;
  href?: string;
  events: EventCardData[];
}) {
  if (events.length === 0) return null;
  return (
    <section className="flex flex-col gap-4">
      <SectionHeading title={title} description={description} href={href} />
      <EventGrid events={events} />
    </section>
  );
}

export function SectionHeading({ title, description, href }: { title: string; description?: ReactNode; href?: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 className="text-2xl font-bold">{title}</h2>
        {description && <p className="mt-1 text-muted-foreground">{description}</p>}
      </div>
      {href && (
        <Link href={href} className="flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
          See all
          <ArrowRightIcon className="size-4" aria-hidden />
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
