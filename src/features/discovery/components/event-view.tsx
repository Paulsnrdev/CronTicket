import { BadgeCheckIcon, CalendarIcon, GlobeIcon, IdCardIcon, MapPinIcon } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { REFUND_POLICIES } from "@/features/checkout/refund-policy";
import { TicketPanel } from "@/features/reservations/components/ticket-panel";
import { formatEventRange } from "@/lib/dates";

import { eventsHref } from "../filters";
import type { PublicEvent } from "../data";
import { Countdown } from "./countdown";
import { EventBadges } from "./event-badges";
import { EventBanner } from "./event-banner";
import { EventMap } from "./event-map";
import { OrganizerAvatar } from "./organizer-avatar";
import { ShareButtons } from "./share-buttons";

// The body of an event page. The public page and the organizer's preview both render it, so the
// preview is what buyers will see. A preview has no sharing and lists tickets without selling them.
export function EventView({ event, url, preview = false }: { event: PublicEvent; url: string; preview?: boolean }) {
  const upcoming = !event.badges.includes("ended") && !event.badges.includes("cancelled");

  return (
    <>
  <EventBanner
    bannerUrl={event.bannerUrl}
    categorySlug={event.categorySlug}
    priority
    sizes="(min-width: 1152px) 1104px, 100vw"
    className="aspect-video rounded-2xl sm:aspect-21/9"
  />

  <div className="mt-8 grid gap-10 lg:grid-cols-3">
    <div className="flex flex-col gap-8 lg:col-span-2">
      <header className="flex flex-col gap-4">
        <EventBadges badges={event.badges} featured={event.isFeatured && upcoming} />
        <Link
          href={eventsHref({ category: event.categorySlug })}
          className="text-sm font-semibold text-primary hover:underline"
        >
          {event.categoryName}
        </Link>
        <h1 className="text-3xl font-extrabold text-balance sm:text-5xl">{event.title}</h1>
        <p className="text-lg text-muted-foreground">{event.summary}</p>
        <ul className="flex flex-col gap-2">
          <li className="flex items-start gap-2">
            <CalendarIcon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
            <time dateTime={event.startsAt.toISOString()}>
              {formatEventRange(event.startsAt, event.endsAt, event.timezone)}
            </time>
          </li>
          <li className="flex items-start gap-2">
            {event.format === "online" ? (
              <>
                <GlobeIcon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                Online event. The joining link is shared with ticket holders.
              </>
            ) : (
              <>
                <MapPinIcon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                <span>
                  {event.venueName}
                  {event.address && `, ${event.address}`}, {event.city}
                </span>
              </>
            )}
          </li>
          {event.minAge && (
            <li className="flex items-start gap-2">
              <IdCardIcon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
              <span className="font-semibold">{event.minAge}+ only</span>
            </li>
          )}
        </ul>
        {upcoming && <Countdown startsAt={event.startsAt.toISOString()} />}
        {!preview && <ShareButtons url={url} title={event.title} />}
      </header>

      <OrganizerCard event={event} />

      <section aria-labelledby="about-heading" className="flex flex-col gap-3">
        <h2 id="about-heading" className="text-2xl font-bold">
          About this event
        </h2>
        <p className="whitespace-pre-line">{event.description}</p>
      </section>

      {event.format === "physical" && (
        <section aria-labelledby="venue-heading" className="flex flex-col gap-3">
          <h2 id="venue-heading" className="text-2xl font-bold">
            Venue
          </h2>
          <p>
            <span className="font-semibold">{event.venueName}</span>
            <br />
            {[event.address, event.city, event.state].filter(Boolean).join(", ")}
          </p>
          <EventMap venue={event} />
        </section>
      )}

      {event.faqs.length > 0 && (
        <section aria-labelledby="faq-heading" className="flex flex-col gap-3">
          <h2 id="faq-heading" className="text-2xl font-bold">
            Frequently asked questions
          </h2>
          <div className="flex flex-col divide-y rounded-xl ring-1 ring-foreground/10">
            {event.faqs.map((faq) => (
              <details key={faq.question} className="px-4 py-3">
                <summary className="cursor-pointer font-semibold">{faq.question}</summary>
                <p className="mt-2 whitespace-pre-line text-muted-foreground">{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="refund-heading" className="flex flex-col gap-2">
        <h2 id="refund-heading" className="text-2xl font-bold">
          Refund policy
        </h2>
        <p className="font-semibold">{REFUND_POLICIES[event.refundPolicy].title}</p>
        <p className="text-muted-foreground">
          {REFUND_POLICIES[event.refundPolicy].detail}{" "}
          <Link href="/refund-policy" className="font-medium text-primary hover:underline">
            How refunds work
          </Link>
        </p>
      </section>
    </div>

    <aside className="lg:sticky lg:top-22 lg:self-start">
      <TicketPanel event={event} preview={preview} />
    </aside>
  </div>
    </>
  );
}

function OrganizerCard({ event }: { event: PublicEvent }) {
  return (
    <section aria-label="Organizer" className="flex items-center gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <OrganizerAvatar name={event.organizerName} logoUrl={event.organizerLogoUrl} />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-xs text-muted-foreground">Organized by</span>
        <span className="flex items-center gap-1 font-semibold">
          <span className="truncate">{event.organizerName}</span>
          {event.organizerVerified && <BadgeCheckIcon className="size-4 shrink-0 text-primary" aria-hidden />}
        </span>
        {event.organizerVerified && <span className="text-xs text-muted-foreground">Verified organizer</span>}
      </div>
      <Button variant="outline" asChild>
        <Link href={`/organizers/${event.organizerSlug}`}>View profile</Link>
      </Button>
    </section>
  );
}
