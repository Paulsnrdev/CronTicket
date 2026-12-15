import { BadgeCheckIcon } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";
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

const where = (event: EventCardData) => (event.format === "online" ? "Online" : `${event.venueName}, ${event.city}`);

function When({ event, className }: { event: EventCardData; className?: string }) {
  return (
    <time dateTime={event.startsAt.toISOString()} className={className}>
      {formatShortDate(event.startsAt, event.timezone)} · {formatTime(event.startsAt, event.timezone)}
    </time>
  );
}

// The whole card is clickable through the title link's ::after overlay, so there's one link per
// event for keyboards and screen readers.
const cardLink =
  "outline-none after:absolute after:inset-0 after:z-10 after:rounded-md focus-visible:after:ring-3 focus-visible:after:ring-ring/50";

// The standard card: picture first, then date and category, title, place and price.
export function EventCard({ event, priority = false, className }: { event: EventCardData; priority?: boolean; className?: string }) {
  const price = priceLabel(event);

  return (
    <article className={cn("group relative flex h-full flex-col gap-3", className)}>
      <div className="relative overflow-hidden rounded-md">
        <EventBanner
          bannerUrl={event.bannerUrl}
          categorySlug={event.categorySlug}
          priority={priority}
          sizes="(min-width: 1280px) 300px, (min-width: 640px) 45vw, 90vw"
          className="aspect-video transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        />
        <EventBadges badges={event.badges} featured={event.isFeatured} className="absolute top-2.5 left-2.5" />
      </div>

      <div className="flex flex-1 flex-col gap-1">
        <p className="flex min-w-0 items-center gap-1.5 text-[0.8125rem] text-muted-foreground">
          <When event={event} className="font-medium text-foreground" />
          <span aria-hidden>·</span>
          <span className="truncate">{event.categoryName}</span>
        </p>
        <h3 className="line-clamp-2 text-[1.0625rem] leading-snug font-semibold tracking-tight">
          <Link href={`/events/${event.slug}`} className={cn(cardLink, "decoration-1 underline-offset-4 group-hover:underline")}>
            {event.title}
          </Link>
        </h3>
        <p className="truncate text-sm text-muted-foreground">{where(event)}</p>
        <div className="mt-auto flex items-center justify-between gap-3 pt-2 text-sm">
          {price ? <span className="font-semibold">{price}</span> : <span />}
          {event.organizerVerified && (
            <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
              <span className="truncate">{event.organizerName}</span>
              <BadgeCheckIcon className="size-3.5 shrink-0 text-primary" aria-label="Verified organizer" />
            </span>
          )}
        </div>
      </div>
    </article>
  );
}

// A compact line: thumbnail beside the details. For ranked lists and dense sidebars.
export function EventRow({ event, rank }: { event: EventCardData; rank?: number }) {
  const price = priceLabel(event);

  return (
    <article className="group relative flex items-center gap-4 py-4">
      {rank !== undefined && (
        <span className="display w-8 shrink-0 text-4xl text-muted-foreground tabular-nums" aria-hidden>
          {rank}
        </span>
      )}
      <div className="relative w-28 shrink-0 overflow-hidden rounded-sm sm:w-36">
        <EventBanner bannerUrl={event.bannerUrl} categorySlug={event.categorySlug} sizes="144px" className="aspect-video" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <When event={event} className="text-[0.8125rem] font-medium" />
        <h3 className="line-clamp-2 leading-snug font-semibold">
          <Link href={`/events/${event.slug}`} className={cn(cardLink, "underline-offset-4 group-hover:underline")}>
            {event.title}
          </Link>
        </h3>
        <p className="truncate text-sm text-muted-foreground">
          {where(event)}
          {price && <> · {price}</>}
        </p>
      </div>
    </article>
  );
}

// The large, image-led treatment for the one event a section leads with.
export function EventFeature({ event, priority = false }: { event: EventCardData; priority?: boolean }) {
  const price = priceLabel(event);

  return (
    <article className="group relative flex flex-col gap-5">
      <div className="relative overflow-hidden rounded-md">
        <EventBanner
          bannerUrl={event.bannerUrl}
          categorySlug={event.categorySlug}
          priority={priority}
          sizes="(min-width: 1280px) 760px, (min-width: 1024px) 60vw, 100vw"
          className="aspect-video transition-transform duration-700 ease-out group-hover:scale-[1.02]"
        />
        <EventBadges badges={event.badges} featured={event.isFeatured} className="absolute top-3 left-3" />
      </div>
      <div className="flex flex-col gap-2">
        <p className="eyebrow text-muted-foreground">
          <When event={event} /> · {event.categoryName}
        </p>
        <h3 className="display text-3xl sm:text-4xl">
          <Link href={`/events/${event.slug}`} className={cn(cardLink, "underline-offset-[6px] group-hover:underline")}>
            {event.title}
          </Link>
        </h3>
        <p className="text-muted-foreground">
          {where(event)}
          {price && <span className="text-foreground"> · {price}</span>}
        </p>
      </div>
    </article>
  );
}
