import { BadgeCheckIcon, BanknoteIcon, CalendarIcon, CalendarPlusIcon, GlobeIcon, MapPinIcon, ScanLineIcon, TicketPercentIcon } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EventBadges } from "@/features/discovery/components/event-badges";
import { priceLabel } from "@/features/discovery/components/event-card";
import { CategoryIcon, EventBanner } from "@/features/discovery/components/event-banner";
import { EventGridSkeleton, EventSection, SectionHeading } from "@/features/discovery/components/event-grid";
import { OrganizerAvatar } from "@/features/discovery/components/organizer-avatar";
import { RotatingWord } from "@/features/discovery/components/rotating-word";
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
import { formatShortDate, formatTime } from "@/lib/dates";

const HERO_CITIES = ["Lagos", "Abuja", "Ibadan", "Port Harcourt", "Enugu"];
const DEFAULT_CITY = "Lagos";
// The first is what the server renders and what screen readers hear.
const HERO_WORDS = ["experience", "concert", "owambe", "conference", "festival", "comedy show"];

// The hero text, organizer pitch and newsletter are static and render instantly. Every data
// section streams in behind its own skeleton, so one slow query never holds up the page.
// Motion (app/motion.css): the hero enters in sequence on first paint; sections below reveal as
// they scroll into view (data-reveal), each with its own treatment.
export default function HomePage() {
  return (
    <>
      <section className="relative z-30 border-b">
        <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1.15fr_1fr] lg:items-center lg:gap-12 lg:py-20">
          <div>
            <p className="motion-rise text-sm font-semibold tracking-wide text-primary uppercase">Discover. Book. Attend.</p>
            <h1 className="mt-4 text-4xl font-extrabold text-balance sm:text-5xl lg:text-6xl">
              <span className="sr-only">Find your next experience. Get your ticket.</span>
              <span aria-hidden>
                <span className="motion-line [--delay:80ms]">
                  <span>
                    Find your next <RotatingWord words={HERO_WORDS} className="text-primary" />
                  </span>
                </span>
                <span className="motion-line [--delay:180ms]">
                  <span>Get your ticket.</span>
                </span>
              </span>
            </h1>
            <p className="motion-rise mt-5 max-w-xl text-lg text-pretty text-muted-foreground [--delay:300ms]">
              Concerts, parties, conferences and festivals across Nigeria. Book in minutes, pay in naira and get in with
              the ticket on your phone.
            </p>
            <div className="mt-8">
              <div className="motion-rise [--delay:400ms]">
                <SearchForm />
              </div>
              <nav aria-label="Popular cities" className="motion-stagger mt-4 flex flex-wrap items-center gap-2 text-sm [--delay:520ms]">
                <span className="text-muted-foreground">Popular:</span>
                {HERO_CITIES.map((city) => (
                  <Link
                    key={city}
                    href={eventsHref({ city })}
                    className="rounded-full border bg-background px-3 py-1 font-medium transition-colors hover:border-primary hover:text-primary"
                  >
                    {city}
                  </Link>
                ))}
              </nav>
              <div className="motion-rise mt-6 flex flex-wrap items-center gap-3 [--delay:600ms]">
                <Button asChild size="lg" className="rounded-full">
                  <Link href="/organizer/events/new">
                    <CalendarPlusIcon aria-hidden />
                    Create Events
                  </Link>
                </Button>
                <Button asChild variant="outline" size="lg" className="rounded-full">
                  <Link href="/pricing">View Pricing</Link>
                </Button>
              </div>
            </div>
          </div>
          <Suspense fallback={<Skeleton className="aspect-[4/3] w-full rounded-2xl" />}>
            <HeroEvent />
          </Suspense>
        </div>
      </section>

      <div className="relative z-0 mx-auto flex w-full max-w-6xl flex-col gap-16 px-4 py-10 sm:px-6 sm:py-12">
        <Suspense fallback={<CategoriesSkeleton />}>
          <Categories />
        </Suspense>
        <Suspense fallback={<EventGridSkeleton />}>
          <FeaturedEvents />
        </Suspense>
        <Suspense fallback={<EventGridSkeleton />}>
          <NearbyEvents />
        </Suspense>
        <Suspense fallback={null}>
          <TrendingEvents />
        </Suspense>
        <Suspense fallback={<EventGridSkeleton />}>
          <FreeEvents />
        </Suspense>
        <Suspense fallback={null}>
          <FeaturedOrganizers />
        </Suspense>
        <OrganizerPitch />
        <Newsletter />
      </div>
    </>
  );
}

// The first featured event, or the next upcoming one when nothing is featured. Featured events
// below skip it, so it never appears twice in a row.
async function heroEvent() {
  const featured = await getFeaturedEvents();
  return featured[0] ?? (await getUpcomingEvents())[0];
}

async function HeroEvent() {
  const event = await heroEvent();
  if (!event) return null;
  const price = priceLabel(event);

  return (
    // Side by side on tablets, where a full-width 16:9 picture would fill the screen.
    <article className="motion-rise group relative overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-foreground/10 transition-shadow hover:shadow-md sm:grid sm:grid-cols-2 lg:block [--delay:160ms]">
      <div className="motion-cover relative [--delay:160ms]">
        <EventBanner
          bannerUrl={event.bannerUrl}
          categorySlug={event.categorySlug}
          priority
          sizes="(min-width: 1024px) 520px, (min-width: 640px) 50vw, 100vw"
          className="card-media aspect-video sm:aspect-auto sm:h-full lg:aspect-video lg:h-auto"
        />
        <EventBadges badges={event.badges} featured={event.isFeatured} className="absolute top-3 left-3" />
      </div>
      <div className="flex flex-col justify-center gap-2 p-5 sm:p-6">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-primary uppercase">
          <CalendarIcon className="size-3.5" aria-hidden />
          <time dateTime={event.startsAt.toISOString()}>
            {formatShortDate(event.startsAt, event.timezone)} · {formatTime(event.startsAt, event.timezone)}
          </time>
        </p>
        <h2 className="text-2xl font-bold text-balance">
          <Link href={`/events/${event.slug}`} className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50">
            {event.title}
          </Link>
        </h2>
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
        <div className="mt-3 flex items-center justify-between gap-4">
          {price && <span className="text-lg font-bold">{price}</span>}
          {/* The card link above already goes there; this is the visible call to action. */}
          <span className="ml-auto inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors group-hover:bg-primary/85" aria-hidden>
            Get tickets
          </span>
        </div>
      </div>
    </article>
  );
}

async function FeaturedEvents() {
  const [featured, hero] = await Promise.all([getFeaturedEvents(), heroEvent()]);
  return <EventSection swipe title="Featured events" href="/events" events={featured.filter((event) => event.id !== hero?.id)} />;
}

async function TrendingEvents() {
  return <EventSection swipe title="Trending this week" description="Most viewed in the last 7 days." events={await getTrendingEvents()} />;
}

async function FreeEvents() {
  return (
    <EventSection swipe
      title="Free events"
      description="No ticket price, just register and go."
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
    <EventSection swipe
      title={`Happening in ${city}`}
      description={nearby.length > 0 ? "Popular events near you." : undefined}
      href={eventsHref({ city })}
      events={events}
    />
  );
}

async function Categories() {
  const categories = await getCategories();
  return (
    <nav aria-labelledby="categories-heading" className="flex flex-col gap-3">
      <h2 id="categories-heading" data-reveal="fade" className="text-sm font-semibold text-muted-foreground">
        Browse by category
      </h2>
      {/* One scrollable row on phones; wraps on wider screens. */}
      <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        {categories.map((category) => (
          <li key={category.slug} data-reveal="left" className="shrink-0">
            <Link
              href={eventsHref({ category: category.slug })}
              className="inline-flex h-10 items-center gap-2 rounded-full border bg-card px-4 text-sm font-medium whitespace-nowrap transition-colors hover:border-primary hover:text-primary"
            >
              <CategoryIcon slug={category.slug} className="size-4 text-primary" />
              {category.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function CategoriesSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading categories">
      <Skeleton className="h-5 w-40" />
      <div className="flex gap-2 overflow-hidden sm:flex-wrap">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-10 w-36 shrink-0 rounded-full" />
        ))}
      </div>
    </div>
  );
}

async function FeaturedOrganizers() {
  const organizers = await getFeaturedOrganizers();
  if (organizers.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      <SectionHeading title="Featured organizers" description="Verified organizers with events coming up." />
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {organizers.map((organizer) => (
          <li key={organizer.slug} data-reveal>
            <Link
              href={`/organizers/${organizer.slug}`}
              className="flex items-center gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10 transition-colors hover:ring-primary"
            >
              <OrganizerAvatar name={organizer.displayName} logoUrl={organizer.logoUrl} />
              <span className="flex min-w-0 flex-col">
                <span className="flex items-center gap-1 font-semibold">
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

const PITCH = [
  { icon: ScanLineIcon, title: "Check guests in with your phone", text: "Scan QR tickets at the door, with your own door team." },
  { icon: BanknoteIcon, title: "Get paid in naira", text: "Request payouts to your Nigerian bank account." },
  { icon: TicketPercentIcon, title: "Sell more", text: "Promo codes, complimentary tickets and live sales figures." },
];

function OrganizerPitch() {
  return (
    <section
      data-reveal="clip"
      className="grid gap-10 rounded-2xl bg-card px-6 py-10 text-card-foreground ring-1 ring-foreground/10 sm:px-10 sm:py-12 lg:grid-cols-2 lg:items-center"
    >
      <div data-reveal className="flex flex-col items-start gap-4">
        <h2 className="text-3xl font-bold sm:text-4xl">Hosting an event?</h2>
        <p className="max-w-lg text-lg text-pretty text-muted-foreground">
          Create your event, sell tickets online and run the door, all from CronTicket. Choose whether buyers pay the
          booking fee or you cover it.
        </p>
        <Button asChild size="lg" className="mt-2 h-11 px-6">
          <Link href="/organizer/onboarding">Start selling tickets</Link>
        </Button>
      </div>
      <ul className="flex flex-col gap-6">
        {PITCH.map(({ icon: Icon, title, text }) => (
          <li key={title} data-reveal className="flex gap-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary dark:bg-primary/15">
              <Icon className="size-5" aria-hidden />
            </span>
            <span>
              <span className="block font-semibold text-card-foreground">{title}</span>
              <span className="text-sm text-muted-foreground">{text}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Newsletter() {
  return (
    <section data-reveal className="grid gap-6 rounded-2xl bg-card p-6 ring-1 ring-foreground/10 sm:p-10 lg:grid-cols-2 lg:items-center">
      <div>
        <h2 className="text-2xl font-bold">Never miss a good night out</h2>
        <p className="mt-2 text-muted-foreground">
          New events, early tickets and offers near you, straight to your inbox.
        </p>
      </div>
      <NewsletterForm />
    </section>
  );
}
