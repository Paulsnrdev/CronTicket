import { BadgeCheckIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { REFUND_POLICIES } from "@/features/checkout/refund-policy";
import { TicketPanel } from "@/features/reservations/components/ticket-panel";
import { formatLongDate, formatShortDate, formatTime } from "@/lib/dates";
import { cn } from "@/lib/utils";

import { eventsHref } from "../filters";
import type { PublicEvent } from "../data";
import { Countdown } from "./countdown";
import { EventBadges } from "./event-badges";
import { EventBanner } from "./event-banner";
import { EventMap } from "./event-map";
import { OrganizerAvatar } from "./organizer-avatar";
import { ShareButtons } from "./share-buttons";

// The body of an event page. The public page and the organizer's and admin's previews all render it,
// so a preview is what buyers will see. A preview has no sharing and lists tickets without selling them.
export function EventView({ event, url, preview = false }: { event: PublicEvent; url: string; preview?: boolean }) {
  const upcoming = !event.badges.includes("ended") && !event.badges.includes("cancelled");

  return (
    <>
      <EventHero event={event} upcoming={upcoming} preview={preview} />

      <div className={cn("grid gap-12 py-10 sm:py-14 lg:grid-cols-12 lg:gap-10", !preview && "page-container")}>
        <div className="flex min-w-0 flex-col gap-14 lg:col-span-7">
          {!preview && <ShareButtons url={url} title={event.title} />}

          <Section id="about" title="About this event">
            <p className="max-w-prose text-[1.0625rem] leading-relaxed whitespace-pre-line">{event.description}</p>
          </Section>

          <Section id="venue" title={event.format === "online" ? "How to join" : "Venue"}>
            {event.format === "online" ? (
              <p className="text-muted-foreground">This event is online. The joining link is shared with ticket holders.</p>
            ) : (
              <div className="flex flex-col gap-4">
                <p>
                  <span className="text-lg font-semibold">{event.venueName}</span>
                  <br />
                  <span className="text-muted-foreground">{[event.address, event.city, event.state].filter(Boolean).join(", ")}</span>
                </p>
                <EventMap venue={event} />
              </div>
            )}
          </Section>

          {event.faqs.length > 0 && (
            <Section id="faq" title="Questions and answers">
              <div className="flex flex-col border-t">
                {event.faqs.map((faq) => (
                  <details key={faq.question} className="group border-b">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-semibold [&::-webkit-details-marker]:hidden">
                      {faq.question}
                      <span className="text-xl leading-none font-normal text-muted-foreground transition-transform group-open:rotate-45" aria-hidden>
                        +
                      </span>
                    </summary>
                    <p className="pb-5 whitespace-pre-line text-muted-foreground">{faq.answer}</p>
                  </details>
                ))}
              </div>
            </Section>
          )}

          <Section id="policies" title="Good to know">
            <dl className="grid gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-2">
              {event.minAge && (
                <Policy term="Age">
                  <span className="font-semibold">{event.minAge}+ only.</span> You may be asked for ID at the door.
                </Policy>
              )}
              {event.format === "physical" && (
                <Policy term="Entry">Show the QR code on your ticket at the entrance. Each ticket admits one person, once.</Policy>
              )}
              <Policy term="Refunds">
                <span className="font-semibold">{REFUND_POLICIES[event.refundPolicy].title}.</span>{" "}
                {REFUND_POLICIES[event.refundPolicy].detail}{" "}
                <Link href="/refund-policy" className="font-medium text-primary hover:underline">
                  How refunds work
                </Link>
              </Policy>
            </dl>
          </Section>

          <OrganizerBlock event={event} />
        </div>

        <aside className="lg:col-span-5 lg:col-start-8">
          <div className="lg:sticky lg:top-24">
            <TicketPanel event={event} preview={preview} />
          </div>
        </aside>
      </div>
    </>
  );
}

// An obsidian hero: the title set large beside the event's picture, and the facts a buyer checks first.
function EventHero({ event, upcoming, preview }: { event: PublicEvent; upcoming: boolean; preview: boolean }) {
  const sameDay = formatShortDate(event.startsAt, event.timezone) === formatShortDate(event.endsAt, event.timezone);
  const facts = [
    { term: "Date", detail: formatLongDate(event.startsAt, event.timezone) },
    {
      term: "Time",
      detail: sameDay
        ? `${formatTime(event.startsAt, event.timezone)} – ${formatTime(event.endsAt, event.timezone)}`
        : `${formatTime(event.startsAt, event.timezone)} until ${formatShortDate(event.endsAt, event.timezone)}`,
    },
    { term: event.format === "online" ? "Where" : "Venue", detail: event.format === "online" ? "Online" : `${event.venueName}, ${event.city}` },
    ...(event.minAge ? [{ term: "Age", detail: `${event.minAge}+ only` }] : []),
  ];

  return (
    <section className={cn("dark", preview && "overflow-hidden rounded-xl")} aria-labelledby="event-title">
      <div className={cn("grid gap-8 py-8 sm:py-12 lg:grid-cols-12 lg:items-center lg:gap-12 lg:py-16", preview ? "px-5 sm:px-8" : "page-container")}>
        <div className="lg:order-2 lg:col-span-6">
          <div className="relative overflow-hidden rounded-md">
            <EventBanner
              bannerUrl={event.bannerUrl}
              categorySlug={event.categorySlug}
              priority
              sizes="(min-width: 1280px) 620px, (min-width: 1024px) 50vw, 100vw"
              className="aspect-video"
            />
          </div>
        </div>

        <div className="flex flex-col gap-6 lg:order-1 lg:col-span-6">
          <div className="flex flex-wrap items-center gap-3">
            <Link href={eventsHref({ category: event.categorySlug })} className="eyebrow text-primary hover:underline">
              {event.categoryName}
            </Link>
            <EventBadges badges={event.badges} featured={event.isFeatured && upcoming} />
          </div>
          <h1 id="event-title" className="display text-5xl sm:text-6xl xl:text-7xl">
            {event.title}
          </h1>
          <p className="max-w-xl text-lg text-pretty text-muted-foreground">{event.summary}</p>

          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t pt-6">
            {facts.map((fact) => (
              <div key={fact.term} className="flex min-w-0 flex-col gap-1">
                <dt className="eyebrow text-muted-foreground">{fact.term}</dt>
                <dd className="text-[0.9375rem] font-medium">{fact.detail}</dd>
              </div>
            ))}
          </dl>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            {upcoming && <Countdown startsAt={event.startsAt.toISOString()} />}
            <Link
              href={`/organizers/${event.organizerSlug}`}
              className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
            >
              By <span className="font-medium text-foreground">{event.organizerName}</span>
              {event.organizerVerified && <BadgeCheckIcon className="size-4 text-primary" aria-label="Verified organizer" />}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-heading`} className="flex flex-col gap-5">
      <h2 id={`${id}-heading`} className="display text-3xl sm:text-4xl">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Policy({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 bg-card p-5">
      <dt className="eyebrow text-muted-foreground">{term}</dt>
      <dd className="text-sm leading-relaxed">{children}</dd>
    </div>
  );
}

function OrganizerBlock({ event }: { event: PublicEvent }) {
  return (
    <section aria-labelledby="organizer-heading" className="flex flex-col gap-5 border-t pt-8 sm:flex-row sm:items-center">
      <OrganizerAvatar name={event.organizerName} logoUrl={event.organizerLogoUrl} size="lg" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="eyebrow text-muted-foreground">Organized by</p>
        <h2 id="organizer-heading" className="flex items-center gap-1.5 text-xl font-semibold">
          <span className="truncate">{event.organizerName}</span>
          {event.organizerVerified && <BadgeCheckIcon className="size-5 shrink-0 text-primary" aria-label="Verified organizer" />}
        </h2>
        {event.organizerDescription && <p className="line-clamp-2 text-sm text-muted-foreground">{event.organizerDescription}</p>}
      </div>
      <Button variant="outline" asChild className="self-start sm:self-center">
        <Link href={`/organizers/${event.organizerSlug}`}>View profile</Link>
      </Button>
    </section>
  );
}
