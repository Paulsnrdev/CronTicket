import {
  BadgeCheckIcon,
  ChevronDownIcon,
  GlobeIcon,
  IdCardIcon,
  MapPinIcon,
  QrCodeIcon,
  ReceiptTextIcon,
  TicketIcon,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { DateTile } from "@/components/shared/date-tile";
import { Button } from "@/components/ui/button";
import { REFUND_POLICIES } from "@/features/checkout/refund-policy";
import { TicketPanel } from "@/features/reservations/components/ticket-panel";
import { formatLongDate, formatShortDate, formatTime } from "@/lib/dates";

import { eventsHref } from "../filters";
import type { PublicEvent } from "../data";
import { Countdown } from "./countdown";
import { EventBadges } from "./event-badges";
import { EventBanner } from "./event-banner";
import { priceLabel } from "./event-card";
import { EventMap } from "./event-map";
import { OrganizerAvatar } from "./organizer-avatar";
import { ShareButtons } from "./share-buttons";

// The body of an event page. The public page and the organizer's preview both render it, so the
// preview is what buyers will see. A preview has no sharing and lists tickets without selling them.
// On desktop the tickets sit beside the banner from the top, so they're on screen straight away.
// Motion (app/motion.css): the cover, heading, facts and ticket panel enter in sequence on first
// paint; the sections below reveal as they scroll in. The ticket panel only enters once and never
// moves after that, so buying is never waiting on an animation.
export function EventView({ event, url, preview = false }: { event: PublicEvent; url: string; preview?: boolean }) {
  const upcoming = !event.badges.includes("ended") && !event.badges.includes("cancelled");
  const price = priceLabel(event);
  const refund = REFUND_POLICIES[event.refundPolicy];

  return (
    <div className="grid gap-10 lg:grid-cols-3">
      <div className="flex min-w-0 flex-col gap-10 lg:col-span-2">
        <div className="motion-cover cover-parallax relative">
          <EventBanner
            bannerUrl={event.bannerUrl}
            categorySlug={event.categorySlug}
            priority
            sizes="(min-width: 1152px) 730px, (min-width: 1024px) 66vw, 100vw"
            className="aspect-video rounded-2xl"
          />
          <EventBadges badges={event.badges} featured={event.isFeatured && upcoming} className="absolute top-3 left-3" />
        </div>

        <header className="motion-stagger flex flex-col gap-4 [--delay:180ms]">
          <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">
            <Link href={eventsHref({ category: event.categorySlug })} className="text-primary hover:underline">
              {event.categoryName}
            </Link>
            {event.city && (
              <>
                <span className="text-muted-foreground" aria-hidden>
                  ·
                </span>
                <Link href={eventsHref({ city: event.city })} className="text-muted-foreground hover:underline">
                  {event.city}
                </Link>
              </>
            )}
          </p>
          <h1 className="text-3xl font-extrabold text-balance sm:text-5xl">{event.title}</h1>
          <p className="text-lg text-muted-foreground">{event.summary}</p>
          <Link
            href={`/organizers/${event.organizerSlug}`}
            className="flex items-center gap-1.5 self-start text-sm hover:underline"
          >
            <span className="text-muted-foreground">By</span>
            <span className="font-semibold">{event.organizerName}</span>
            {event.organizerVerified && <BadgeCheckIcon className="size-4 text-primary" aria-label="Verified organizer" />}
          </Link>
          {upcoming && <Countdown startsAt={event.startsAt.toISOString()} />}
        </header>

        <ul className="motion-stagger grid gap-4 sm:grid-cols-2 [--delay:420ms]" aria-label="Event details">
          <Fact
            icon={<DateTile date={event.startsAt} timeZone={event.timezone} />}
            title={<time dateTime={event.startsAt.toISOString()}>{formatLongDate(event.startsAt, event.timezone)}</time>}
            detail={timeRange(event)}
          />
          {event.format === "online" ? (
            <Fact icon={<FactIcon icon={GlobeIcon} />} title="Online event" detail="The joining link is shared with ticket holders." />
          ) : (
            <Fact
              icon={<FactIcon icon={MapPinIcon} />}
              title={event.venueName}
              detail={place(event.address, event.city)}
            />
          )}
          {price && (
            <Fact
              icon={<FactIcon icon={TicketIcon} />}
              title={price}
              detail={event.isFree ? "Register to get your ticket." : "Fees shown at checkout."}
            />
          )}
          {event.minAge && (
            <Fact
              icon={<FactIcon icon={IdCardIcon} />}
              title={`${event.minAge}+ only`}
              detail={`Guests must be ${event.minAge} or older.`}
            />
          )}
        </ul>

        {!preview && <ShareButtons url={url} title={event.title} />}

        <Section id="about" title="About this event">
          <p className="max-w-prose leading-relaxed whitespace-pre-line">{event.description}</p>
        </Section>
      </div>

      {/* Desktop: beside everything, from the top. Phones: after "About", before the details. */}
      <aside className="motion-rise lg:sticky lg:top-22 lg:col-start-3 lg:row-span-2 lg:row-start-1 lg:self-start [--delay:260ms]">
        <TicketPanel event={event} preview={preview} />
      </aside>

      <div className="flex min-w-0 flex-col gap-10 lg:col-span-2">
        {event.format === "physical" && (
          <Section id="venue" title="Venue">
            <p>
              <span className="font-semibold">{event.venueName}</span>
              <br />
              <span className="text-muted-foreground">
                {place(event.address, event.city, event.state)}
              </span>
            </p>
            <EventMap venue={event} />
          </Section>
        )}

        <Section id="good-to-know" title="Good to know">
          <ul className="grid gap-3 sm:grid-cols-2">
            <Note icon={ReceiptTextIcon} title={refund.title}>
              {refund.detail}{" "}
              <Link href="/refund-policy" className="font-medium text-primary hover:underline">
                How refunds work
              </Link>
            </Note>
            {event.format === "online" ? (
              <Note icon={QrCodeIcon} title="Joining">
                Your ticket and the joining link arrive by email and in your account.
              </Note>
            ) : (
              <Note icon={QrCodeIcon} title="Entry">
                Show the QR code on your ticket at the entrance, on your phone or printed.
              </Note>
            )}
          </ul>
        </Section>

        {event.faqs.length > 0 && (
          <Section id="faq" title="Frequently asked questions">
            <div className="flex flex-col divide-y rounded-xl bg-card ring-1 ring-foreground/10">
              {event.faqs.map((faq) => (
                <details key={faq.question} className="group px-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-semibold [&::-webkit-details-marker]:hidden">
                    {faq.question}
                    <ChevronDownIcon className="size-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <p className="pb-4 whitespace-pre-line text-muted-foreground">{faq.answer}</p>
                </details>
              ))}
            </div>
          </Section>
        )}

        <Section id="host" title="Your host">
          <OrganizerCard event={event} />
        </Section>
      </div>
    </div>
  );
}

// Address parts without blanks or repeats, so Lagos city in Lagos state reads "Lagos" once.
const place = (...parts: (string | null)[]) => [...new Set(parts.filter(Boolean))].join(", ");

// "16:00 – 22:00", or "16:00 – Sat, 26 Dec, 04:00" when it runs past midnight.
function timeRange({ startsAt, endsAt, timezone }: PublicEvent) {
  const start = formatTime(startsAt, timezone);
  const endDay = formatShortDate(endsAt, timezone);
  return formatShortDate(startsAt, timezone) === endDay
    ? `${start} – ${formatTime(endsAt, timezone)}`
    : `${start} – ${endDay}, ${formatTime(endsAt, timezone)}`;
}

function Fact({ icon, title, detail }: { icon: ReactNode; title: ReactNode; detail: string }) {
  return (
    <li className="flex items-center gap-3">
      {icon}
      <div className="flex min-w-0 flex-col">
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-muted-foreground">{detail}</span>
      </div>
    </li>
  );
}

function FactIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-card ring-1 ring-foreground/10">
      <Icon className="size-5 text-primary" aria-hidden />
    </span>
  );
}

function Note({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <li className="flex flex-col gap-1 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <Icon className="mb-1 size-5 text-primary" aria-hidden />
      <span className="font-semibold">{title}</span>
      <span className="text-sm text-muted-foreground">{children}</span>
    </li>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section data-reveal aria-labelledby={`${id}-heading`} className="flex flex-col gap-4">
      <h2 id={`${id}-heading`} className="text-2xl font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function OrganizerCard({ event }: { event: PublicEvent }) {
  return (
    <div className="flex flex-col gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
      <div className="flex items-center gap-4">
        <OrganizerAvatar name={event.organizerName} logoUrl={event.organizerLogoUrl} />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-1 font-semibold">
            <span className="min-w-0 break-words">{event.organizerName}</span>
            {event.organizerVerified && <BadgeCheckIcon className="size-4 shrink-0 text-primary" aria-hidden />}
          </span>
          {event.organizerVerified && <span className="text-sm text-muted-foreground">Verified organizer</span>}
        </div>
        <Button variant="outline" asChild>
          <Link href={`/organizers/${event.organizerSlug}`}>View profile</Link>
        </Button>
      </div>
      {event.organizerDescription && (
        <p className="line-clamp-3 text-sm text-muted-foreground">{event.organizerDescription}</p>
      )}
    </div>
  );
}
