import { BadgeCheckIcon, CalendarIcon, GlobeIcon, MapPinIcon } from "lucide-react";
import Link from "next/link";

import { formatShortDate, formatTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

import type { EventCard as EventCardData } from "../data";
import { EventBadges } from "./event-badges";
import { EventBanner } from "./event-banner";

export function priceLabel(event: { isFree: boolean; priceFrom: number | null; currency: string }) {
  if (event.isFree) return "Free";
  if (event.priceFrom === null) return null;
  return `From ${formatMoney(event.priceFrom, event.currency)}`;
}

export function EventCard({ event, priority = false }: { event: EventCardData; priority?: boolean }) {
  const price = priceLabel(event);

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10 transition-shadow duration-300 hover:shadow-md hover:ring-foreground/20">
      <div className="relative">
        <EventBanner
          bannerUrl={event.bannerUrl}
          categorySlug={event.categorySlug}
          priority={priority}
          sizes="(min-width: 1024px) 280px, (min-width: 640px) 45vw, 90vw"
          className="card-media aspect-video"
        />
        <EventBadges badges={event.badges} featured={event.isFeatured} className="absolute top-2 left-2" />
      </div>

      <div className="card-body flex flex-1 flex-col gap-2 p-4">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-primary uppercase">
          <CalendarIcon className="size-3.5" aria-hidden />
          <time dateTime={event.startsAt.toISOString()}>
            {formatShortDate(event.startsAt, event.timezone)} · {formatTime(event.startsAt, event.timezone)}
          </time>
        </p>
        <h3 className="line-clamp-2 text-base font-bold">
          {/* The whole card is clickable through this link's ::after overlay. */}
          <Link href={`/events/${event.slug}`} className="outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50">
            {event.title}
          </Link>
        </h3>
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          {event.format === "online" ? (
            <>
              <GlobeIcon className="size-3.5 shrink-0" aria-hidden />
              Online
            </>
          ) : (
            <>
              <MapPinIcon className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">
                {event.venueName}, {event.city}
              </span>
            </>
          )}
        </p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-2 text-sm">
          <span className="flex min-w-0 items-center gap-1 text-muted-foreground">
            <span className="truncate">{event.organizerName}</span>
            {event.organizerVerified && (
              <BadgeCheckIcon className="size-3.5 shrink-0 text-primary" aria-label="Verified organizer" />
            )}
          </span>
          {price && <span className="shrink-0 font-semibold">{price}</span>}
        </div>
      </div>
    </article>
  );
}
