import { BadgeCheckIcon } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CategoryIcon } from "@/features/discovery/components/event-banner";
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

const HERO_CITIES = ["Lagos", "Abuja", "Ibadan", "Port Harcourt", "Enugu"];
const DEFAULT_CITY = "Lagos";

// The hero, organizer pitch and newsletter are static and render instantly. Every data
// section streams in behind its own skeleton, so one slow query never holds up the page.
export default function HomePage() {
  return (
    <>
      <section className="border-b bg-linear-to-b from-primary/10 to-background">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-16 sm:px-6 sm:py-24">
          <div className="max-w-3xl">
            <p className="text-sm font-semibold tracking-wide text-primary uppercase">Discover. Book. Attend.</p>
            <h1 className="mt-4 text-4xl font-extrabold text-balance sm:text-6xl">
              Find your next experience. Get your ticket.
            </h1>
            <p className="mt-6 max-w-2xl text-lg text-pretty text-muted-foreground">
              Discover concerts, parties, conferences, festivals and exciting experiences happening around you.
              Find your next event and secure your ticket with CronTicket.
            </p>
          </div>
          <div className="max-w-3xl">
            <SearchForm />
            <nav aria-label="Popular cities" className="mt-4 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">Popular:</span>
              {HERO_CITIES.map((city) => (
                <Link
                  key={city}
                  href={eventsHref({ city })}
                  className="rounded-full border bg-background px-3 py-1 font-medium hover:border-primary hover:text-primary"
                >
                  {city}
                </Link>
              ))}
            </nav>
          </div>
        </div>
      </section>

      <div className="mx-auto flex w-full max-w-6xl flex-col gap-16 px-4 py-12 sm:px-6">
        <Suspense fallback={<EventGridSkeleton />}>
          <FeaturedEvents />
        </Suspense>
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
        <Suspense fallback={null}>
          <FeaturedOrganizers />
        </Suspense>
        <OrganizerPitch />
        <Newsletter />
      </div>
    </>
  );
}

async function FeaturedEvents() {
  return <EventSection title="Featured events" href="/events" events={await getFeaturedEvents()} />;
}

async function TrendingEvents() {
  return <EventSection title="Trending this week" description="Most viewed in the last 7 days." events={await getTrendingEvents()} />;
}

async function UpcomingEvents() {
  return <EventSection title="Coming up soon" href="/events" events={await getUpcomingEvents()} />;
}

async function FreeEvents() {
  return (
    <EventSection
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
    <EventSection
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
    <section className="flex flex-col gap-4">
      <SectionHeading title="Browse by category" />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {categories.map((category) => (
          <li key={category.slug}>
            <Link
              href={eventsHref({ category: category.slug })}
              className="flex h-full flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10 transition-colors hover:ring-primary"
            >
              <CategoryIcon slug={category.slug} className="size-6 text-primary" />
              <span className="text-sm font-semibold">{category.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CategoriesSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading categories">
      <Skeleton className="h-8 w-56" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {Array.from({ length: 12 }, (_, i) => (
          <Skeleton key={i} className="h-24" />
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
          <li key={organizer.slug}>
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

function OrganizerPitch() {
  return (
    <section className="flex flex-col items-start gap-4 rounded-2xl bg-primary px-6 py-10 text-primary-foreground sm:px-10">
      <h2 className="text-3xl font-bold">Hosting an event?</h2>
      <p className="max-w-2xl text-lg text-pretty">
        Sell tickets online, check guests in with your phone and get paid to your Nigerian bank account. Buyers
        pay the fees, so you keep your full ticket price.
      </p>
      <Button asChild size="lg" variant="secondary" className="h-11 px-6">
        <Link href="/organizer/onboarding">Start selling tickets</Link>
      </Button>
    </section>
  );
}

function Newsletter() {
  return (
    <section className="grid gap-6 rounded-2xl bg-card p-6 ring-1 ring-foreground/10 sm:p-10 lg:grid-cols-2 lg:items-center">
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
