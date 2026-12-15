import { ArrowRightIcon, BadgeCheckIcon } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EventFeature, EventRow, priceLabel } from "@/features/discovery/components/event-card";
import { EventBanner } from "@/features/discovery/components/event-banner";
import { EventGridSkeleton, EventSection, SectionHeading } from "@/features/discovery/components/event-grid";
import { OrganizerAvatar } from "@/features/discovery/components/organizer-avatar";
import { SearchForm } from "@/features/discovery/components/search-form";
import { eventsHref } from "@/features/discovery/filters";
import {
  getCategories,
  getEventsInCity,
  getFeaturedEvents,
  getFeaturedOrganizers,
  getFreeEvents,
  getTrendingEvents,
  getUpcomingEvents,
} from "@/features/discovery/queries";
import { NewsletterForm } from "@/features/newsletter/components/newsletter-form";
import { formatShortDate } from "@/lib/dates";
import { POPULAR_CITIES } from "@/lib/nigeria";

const HERO_CITIES = ["Lagos", "Abuja", "Ibadan", "Port Harcourt", "Enugu"];
const DEFAULT_CITY = "Lagos";

// The hero copy, search, organizer pitch and newsletter are static and render instantly. Every data
// section streams in behind its own skeleton, so one slow query never holds up the page.
export default function HomePage() {
  return (
    <>
      <Hero />

      <Suspense fallback={null}>
        <Spotlight />
      </Suspense>

      <div className="page-container flex flex-col gap-24 py-20 sm:gap-28">
        <Suspense fallback={<EventGridSkeleton />}>
          <NearbyEvents />
        </Suspense>
        <Suspense fallback={<CategoriesSkeleton />}>
          <Categories />
        </Suspense>
        <Suspense fallback={null}>
          <TrendingEvents />
        </Suspense>
        <Suspense fallback={<EventGridSkeleton />}>
          <UpcomingEvents />
        </Suspense>
        <Suspense fallback={<EventGridSkeleton />}>
          <FreeEvents />
        </Suspense>
        <Cities />
        <Suspense fallback={null}>
          <FeaturedOrganizers />
        </Suspense>
      </div>

      <OrganizerPitch />
      <Newsletter />
    </>
  );
}

function Hero() {
  return (
    <section className="border-b">
      <div className="page-container grid gap-12 py-12 sm:py-16 lg:grid-cols-12 lg:items-end lg:gap-10 lg:py-20">
        <div className="flex flex-col gap-8 lg:col-span-7">
          <p className="eyebrow text-primary">Discover. Book. Attend.</p>
          <h1 className="display text-[3.25rem] sm:text-7xl xl:text-[5.75rem]">
            Find something worth <em className="text-primary">showing up</em> for.
          </h1>
          <p className="max-w-xl text-lg text-pretty text-muted-foreground">
            Concerts, parties, conferences and festivals across Nigeria. Book in minutes, pay in naira, and get in
            with the ticket on your phone.
          </p>
          <div className="flex max-w-2xl flex-col gap-4">
            <SearchForm />
            <nav aria-label="Popular cities" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span className="text-muted-foreground">Popular</span>
              {HERO_CITIES.map((city) => (
                <Link
                  key={city}
                  href={eventsHref({ city })}
                  className="font-medium underline decoration-foreground/20 underline-offset-4 hover:text-primary hover:decoration-primary"
                >
                  {city}
                </Link>
              ))}
              <Link
                href={eventsHref({ when: "weekend" })}
                className="font-medium underline decoration-foreground/20 underline-offset-4 hover:text-primary hover:decoration-primary"
              >
                This weekend
              </Link>
            </nav>
          </div>
        </div>
        <div className="lg:col-span-5">
          <Suspense fallback={<Skeleton className="aspect-4/5 w-full rounded-md" />}>
            <HeroEvent />
          </Suspense>
        </div>
      </div>
    </section>
  );
}

// The first featured event, or the next one coming up, as the hero's picture: the homepage opens on
// a real event rather than stock photography.
async function HeroEvent() {
  const [featured, upcoming] = await Promise.all([getFeaturedEvents(), getUpcomingEvents()]);
  const event = featured[0] ?? upcoming[0];
  if (!event) return null;
  const price = priceLabel(event);

  return (
    <article className="group dark relative overflow-hidden rounded-md">
      <EventBanner
        bannerUrl={event.bannerUrl}
        categorySlug={event.categorySlug}
        priority
        sizes="(min-width: 1280px) 520px, (min-width: 1024px) 40vw, 100vw"
        className="aspect-4/5 transition-transform duration-700 ease-out group-hover:scale-[1.02] sm:aspect-video lg:aspect-4/5"
      />
      {/* A scrim only under the caption, so the picture stays clean above it. */}
      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-2 bg-linear-to-t from-black/85 via-black/60 to-transparent p-5 pt-20 text-white sm:p-6 sm:pt-24">
        <p className="eyebrow text-white/75">
          {event.isFeatured ? "Featured" : "Coming up"} · {formatShortDate(event.startsAt, event.timezone)}
        </p>
        <h2 className="display text-3xl sm:text-4xl">
          <Link
            href={`/events/${event.slug}`}
            className="outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/60"
          >
            {event.title}
          </Link>
        </h2>
        <p className="text-sm text-white/80">
          {event.format === "online" ? "Online" : `${event.venueName}, ${event.city}`}
          {price && <> · {price}</>}
        </p>
      </div>
    </article>
  );
}

// An obsidian band right under the hero: the featured events after the one the hero shows.
async function Spotlight() {
  const featured = await getFeaturedEvents();
  const [lead, ...rest] = featured.slice(1);
  if (!lead) return null;

  return (
    <section aria-labelledby="spotlight-heading" className="dark">
      <div className="page-container grid grid-cols-1 gap-12 py-16 sm:py-20 lg:grid-cols-12 lg:gap-10">
        <div className="flex flex-col gap-3 lg:col-span-12">
          <p className="eyebrow text-primary">Spotlight</p>
          <h2 id="spotlight-heading" className="display text-4xl sm:text-5xl">
            Featured on CronTicket
          </h2>
        </div>
        <div className="lg:col-span-7">
          <EventFeature event={lead} />
        </div>
        {rest.length > 0 && (
          <ul className="flex flex-col divide-y border-y lg:col-span-5 lg:self-start">
            {rest.map((event) => (
              <li key={event.id}>
                <EventRow event={event} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

async function TrendingEvents() {
  const events = await getTrendingEvents();
  if (events.length === 0) return null;
  return (
    <section className="flex flex-col gap-8">
      <SectionHeading title="Trending this week" description="The most viewed events in the last seven days." href="/events" />
      <ol className="grid grid-cols-1 gap-x-10 md:grid-cols-2">
        {events.map((event, i) => (
          <li key={event.id} className="border-b">
            <EventRow event={event} rank={i + 1} />
          </li>
        ))}
      </ol>
    </section>
  );
}

async function UpcomingEvents() {
  return <EventSection title="Coming up soon" href="/events" events={await getUpcomingEvents()} />;
}

async function FreeEvents() {
  return (
    <EventSection
      title="Free to attend"
      description="No ticket price. Register and go."
      href={eventsHref({ price: "free" })}
      events={await getFreeEvents()}
    />
  );
}

// Vercel reports the visitor's city from their IP. If we have nothing there (or no header, as in
// local development), fall back to Lagos so the section is never empty.
async function NearbyEvents() {
  let detected = "";
  try {
    detected = decodeURIComponent((await headers()).get("x-vercel-ip-city") ?? "");
  } catch {
    // A malformed header is treated as no location.
  }

  const nearby = detected ? await getEventsInCity(detected) : [];
  const city = nearby.length > 0 ? detected : DEFAULT_CITY;
  const events = nearby.length > 0 ? nearby : await getEventsInCity(DEFAULT_CITY);

  return (
    <EventSection
      title={`Happening in ${city}`}
      description={nearby.length > 0 ? "Popular events near you." : undefined}
      href={eventsHref({ city })}
      events={events}
    />
  );
}

// An index rather than icon tiles: numbered, set in the display face, with a rule between rows.
async function Categories() {
  const categories = await getCategories();
  if (categories.length === 0) return null;
  return (
    <section className="flex flex-col gap-8">
      <SectionHeading title="Browse by category" href="/events" linkLabel="All events" />
      <ul className="grid sm:grid-cols-2 sm:gap-x-10 lg:grid-cols-3">
        {categories.map((category, i) => (
          <li key={category.slug} className="border-b">
            <Link
              href={eventsHref({ category: category.slug })}
              className="group flex items-baseline gap-4 py-4 hover:text-primary"
            >
              <span className="w-6 shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                {String(i + 1).padStart(2, "0")}
              </span>
              <span className="display flex-1 text-2xl sm:text-[1.75rem]">{category.name}</span>
              <ArrowRightIcon
                className="size-4 shrink-0 -translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100"
                aria-hidden
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CategoriesSkeleton() {
  return (
    <div className="flex flex-col gap-8" aria-busy="true" aria-label="Loading categories">
      <Skeleton className="h-10 w-64" />
      <div className="grid gap-x-10 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 9 }, (_, i) => (
          <Skeleton key={i} className="h-10" />
        ))}
      </div>
    </div>
  );
}

function Cities() {
  return (
    <section className="flex flex-col gap-8">
      <SectionHeading title="Go out in another city" description="Events across Nigeria, wherever you are this weekend." />
      <ul className="flex flex-wrap gap-x-3 gap-y-1">
        {POPULAR_CITIES.map((city, i) => (
          <li key={city} className="display flex items-baseline gap-3 text-3xl sm:text-4xl">
            <Link href={eventsHref({ city })} className="underline-offset-[6px] hover:text-primary hover:underline">
              {city}
            </Link>
            {i < POPULAR_CITIES.length - 1 && (
              <span className="text-muted-foreground/50" aria-hidden>
                /
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

async function FeaturedOrganizers() {
  const organizers = await getFeaturedOrganizers();
  if (organizers.length === 0) return null;

  return (
    <section className="flex flex-col gap-8">
      <SectionHeading title="Organizers to follow" description="Verified organizers with events coming up." />
      <ul className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
        {organizers.map((organizer) => (
          <li key={organizer.slug} className="border-b">
            <Link href={`/organizers/${organizer.slug}`} className="group flex items-center gap-4 py-4">
              <OrganizerAvatar name={organizer.displayName} logoUrl={organizer.logoUrl} />
              <span className="flex min-w-0 flex-col">
                <span className="flex items-center gap-1 font-semibold group-hover:text-primary">
                  <span className="truncate">{organizer.displayName}</span>
                  <BadgeCheckIcon className="size-4 shrink-0 text-primary" aria-label="Verified organizer" />
                </span>
                <span className="text-sm text-muted-foreground">
                  {organizer.upcomingCount} upcoming {organizer.upcomingCount === 1 ? "event" : "events"}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const PITCH_POINTS = [
  { title: "Sell online", detail: "Ticket tiers, presales, promo codes and an embeddable ticket box for your own site." },
  { title: "Check guests in", detail: "Scan QR tickets at the door with any phone. Duplicate entries are refused." },
  { title: "Get paid in naira", detail: "Payouts to your Nigerian bank account. You choose whether buyers pay the fee." },
];

function OrganizerPitch() {
  return (
    <section aria-labelledby="pitch-heading" className="dark">
      <div className="page-container grid gap-12 py-20 sm:py-24 lg:grid-cols-12 lg:gap-10">
        <div className="flex flex-col items-start gap-6 lg:col-span-5">
          <p className="eyebrow text-primary">For organizers</p>
          <h2 id="pitch-heading" className="display text-5xl sm:text-6xl">
            Hosting an event? Sell out with CronTicket.
          </h2>
          <Button asChild size="lg">
            <Link href="/organizer/onboarding">Start selling tickets</Link>
          </Button>
        </div>
        <ol className="grid gap-px self-end overflow-hidden rounded-md border bg-border sm:grid-cols-3 lg:col-span-7">
          {PITCH_POINTS.map((point, i) => (
            <li key={point.title} className="flex flex-col gap-3 bg-background p-6">
              <span className="font-mono text-xs text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="text-lg font-semibold">{point.title}</h3>
              <p className="text-sm text-muted-foreground">{point.detail}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Newsletter() {
  return (
    <section aria-labelledby="newsletter-heading" className="page-container grid gap-8 pt-24 lg:grid-cols-12 lg:items-end lg:gap-10">
      <div className="flex flex-col gap-3 lg:col-span-6">
        <h2 id="newsletter-heading" className="display text-4xl sm:text-5xl">
          Never miss a good night out.
        </h2>
        <p className="text-muted-foreground">New events, early tickets and offers near you, straight to your inbox.</p>
      </div>
      <div className="lg:col-span-5 lg:col-start-8">
        <NewsletterForm />
      </div>
    </section>
  );
}

