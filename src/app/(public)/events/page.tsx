import { SearchXIcon, SlidersHorizontalIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EventGrid } from "@/features/discovery/components/event-grid";
import { FiltersForm } from "@/features/discovery/components/filters-form";
import { eventsHref, PAGE_SIZE, parseFilters, type EventFilters } from "@/features/discovery/filters";
import { getCategories, searchEvents } from "@/features/discovery/queries";

export const metadata: Metadata = {
  title: "Explore events",
  description: "Search concerts, parties, conferences, festivals and more across Nigeria. Filter by city, date, price and category.",
  alternates: { canonical: "/events" },
};

export default function ExplorePage(props: PageProps<"/events">) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-extrabold sm:text-4xl">Explore events</h1>
      <Suspense fallback={<ExploreSkeleton />}>
        <Explore searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Explore({ searchParams }: Pick<PageProps<"/events">, "searchParams">) {
  const filters = parseFilters(await searchParams);
  const [categories, { events, total }] = await Promise.all([getCategories(), searchEvents(filters)]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const category = categories.find((c) => c.slug === filters.category);

  return (
    <div className="mt-6 grid gap-8 lg:grid-cols-4">
      {/* Phones get the filters folded away above the results; desktops get a sidebar. */}
      <details className="rounded-xl bg-card p-4 ring-1 ring-foreground/10 lg:hidden">
        <summary className="flex cursor-pointer items-center gap-2 font-semibold">
          <SlidersHorizontalIcon className="size-4" aria-hidden />
          Filters
        </summary>
        <div className="mt-4">
          <FiltersForm filters={filters} categories={categories} idPrefix="m" />
        </div>
      </details>
      <aside className="hidden lg:block" aria-label="Filters">
        <FiltersForm filters={filters} categories={categories} idPrefix="d" />
      </aside>

      <section className="flex flex-col gap-4 lg:col-span-3" aria-labelledby="results-heading">
        {/* Keeps the headings in order (page title, then this, then each event) for screen readers. */}
        <h2 id="results-heading" className="sr-only">
          Results
        </h2>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {total === 1 ? "1 event" : `${total.toLocaleString("en-NG")} events`}
          {filters.q && <> for &ldquo;{filters.q}&rdquo;</>}
          {category && <> in {category.name}</>}
          {filters.city && <> in {filters.city}</>}
        </p>

        {events.length === 0 ? (
          <NoResults />
        ) : (
          <>
            <EventGrid events={events} columns={3} leadsPage />
            {pages > 1 && <Pagination filters={filters} pages={pages} />}
          </>
        )}
      </section>
    </div>
  );
}

function Pagination({ filters, pages }: { filters: EventFilters; pages: number }) {
  const { page } = filters;
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-4">
      {page > 1 ? (
        <Button variant="outline" asChild>
          <Link href={eventsHref({ ...filters, page: page - 1 })}>Previous</Link>
        </Button>
      ) : (
        <span />
      )}
      <span className="text-sm text-muted-foreground">
        Page {page} of {pages}
      </span>
      {page < pages ? (
        <Button variant="outline" asChild>
          <Link href={eventsHref({ ...filters, page: page + 1 })}>Next</Link>
        </Button>
      ) : (
        <span />
      )}
    </nav>
  );
}

function NoResults() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-16 text-center">
      <SearchXIcon className="size-8 text-muted-foreground" aria-hidden />
      <h2 className="text-lg font-semibold">No events match your search</h2>
      <p className="max-w-sm text-sm text-muted-foreground">
        Try fewer filters, another date, or a nearby city.
      </p>
      <Button variant="outline" asChild>
        <Link href="/events">See all events</Link>
      </Button>
    </div>
  );
}

function ExploreSkeleton() {
  return (
    <div className="mt-6 grid gap-8 lg:grid-cols-4" aria-busy="true" aria-label="Loading events">
      <Skeleton className="h-12 lg:h-144" />
      <div className="grid gap-4 sm:grid-cols-2 lg:col-span-3 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-72" />
        ))}
      </div>
    </div>
  );
}
