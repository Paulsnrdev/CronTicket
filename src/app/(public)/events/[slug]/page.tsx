import { BadgeCheckIcon, CalendarIcon, GlobeIcon, IdCardIcon, MapPinIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { REFUND_POLICIES } from "@/features/checkout/refund-policy";
import { Countdown } from "@/features/discovery/components/countdown";
import { EventBadges } from "@/features/discovery/components/event-badges";
import { EventBanner } from "@/features/discovery/components/event-banner";
import { priceLabel } from "@/features/discovery/components/event-card";
import { EventGridSkeleton, EventSection } from "@/features/discovery/components/event-grid";
import { EventJsonLd } from "@/features/discovery/components/event-json-ld";
import { EventMap } from "@/features/discovery/components/event-map";
import { OrganizerAvatar } from "@/features/discovery/components/organizer-avatar";
import { ShareButtons } from "@/features/discovery/components/share-buttons";
import { TicketPanel } from "@/features/reservations/components/ticket-panel";
import { ViewBeacon } from "@/features/discovery/components/view-beacon";
import type { PublicEvent } from "@/features/discovery/data";
import { eventsHref } from "@/features/discovery/filters";
import { getEvent, getRelatedEvents } from "@/features/discovery/queries";
import { formatEventRange, formatLongDate } from "@/lib/dates";
import { env } from "@/lib/env";

export async function generateMetadata({ params }: PageProps<"/events/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const event = await getEvent(slug);
  // Crawlers wait for metadata, so they get the not-found page (marked noindex) rather than a
  // loading shell. The status is still 200 because the response has started streaming.
  if (!event) notFound();

  const where = event.format === "online" ? "Online" : `${event.venueName}, ${event.city}`;
  return {
    title: event.title,
    description: `${formatLongDate(event.startsAt, event.timezone)} · ${where}. ${event.summary}`,
    alternates: { canonical: `/events/${event.slug}` },
    openGraph: {
      title: event.title,
      description: event.summary,
      type: "website",
      images: event.bannerUrl ? [event.bannerUrl] : undefined,
    },
  };
}

// Event pages are cached per slug and refreshed in the background (ISR), so the params are read
// inside the boundary: the page shell is shared, the details stream in on a first visit.
export default function EventPage(props: PageProps<"/events/[slug]">) {
  return (
    <Suspense fallback={<EventSkeleton />}>
      <EventDetails params={props.params} />
    </Suspense>
  );
}

async function EventDetails({ params }: Pick<PageProps<"/events/[slug]">, "params">) {
  const { slug } = await params;
  const event = await getEvent(slug);
  if (!event) notFound();

  const url = new URL(`/events/${event.slug}`, env().NEXT_PUBLIC_APP_URL).toString();
  const upcoming = !event.badges.includes("ended") && !event.badges.includes("cancelled");
  const price = priceLabel(event);

  return (
    <>
      <EventJsonLd event={event} url={url} />
      <ViewBeacon eventId={event.id} />

      {/* Bottom padding keeps the footer clear of the mobile ticket bar. */}
      <div className="mx-auto w-full max-w-6xl px-4 py-6 pb-28 sm:px-6 lg:pb-10">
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
              <ShareButtons url={url} title={event.title} />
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

          <aside className="lg:sticky lg:top-6 lg:self-start">
            <TicketPanel event={event} />
          </aside>
        </div>

        <div className="mt-16">
          <Suspense fallback={<EventGridSkeleton />}>
            <RelatedEvents event={event} />
          </Suspense>
        </div>
      </div>

      {/* Phones: the ticket list is far down the page, so keep a way to it on screen. */}
      {upcoming && event.tiers.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-background/95 px-4 py-3 backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
            <span className="font-semibold">{price}</span>
            <Button asChild size="lg" className="h-11 px-6">
              <a href="#tickets">See tickets</a>
            </Button>
          </div>
        </div>
      )}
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

async function RelatedEvents({ event }: { event: PublicEvent }) {
  const related = await getRelatedEvents({ id: event.id, categorySlug: event.categorySlug });
  return <EventSection title={`More ${event.categoryName.toLowerCase()}`} events={related} />;
}

function EventSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6" aria-busy="true" aria-label="Loading event">
      <Skeleton className="aspect-video w-full rounded-2xl sm:aspect-21/9" />
      <div className="mt-8 grid gap-10 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-12 w-4/5" />
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-2/3" />
        </div>
        <Skeleton className="h-72" />
      </div>
    </div>
  );
}
