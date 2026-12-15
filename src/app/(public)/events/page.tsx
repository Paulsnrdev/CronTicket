import { SearchXIcon, XIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EventGrid } from "@/features/discovery/components/event-grid";
import { FiltersForm } from "@/features/discovery/components/filters-form";
import { FiltersSheet } from "@/features/discovery/components/filters-sheet";
import { eventsHref, PAGE_SIZE, parseFilters, WHEN_OPTIONS, type EventFilters } from "@/features/discovery/filters";
import { getCategories, searchEvents } from "@/features/discovery/queries";
import { formatMoney, nairaToKobo } from "@/lib/money";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Explore events",
  description: "Search concerts, parties, conferences, festivals and more across Nigeria. Filter by city, date, price and category.",
  alternates: { canonical: "/events" },
};

export default function ExplorePage(props: PageProps<"/events">) {
  return (
    <div className="page-container py-10 sm:py-14">
      <header className="flex flex-col gap-2">
        <p className="eyebrow text-primary">Explore</p>
        <h1 className="display text-5xl sm:text-6xl">Find an event</h1>
      </header>
      <Suspense fallback={<ExploreSkeleton />}>
        <Explore searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

type Categories = Awaited<ReturnType<typeof getCategories>>;

async function Explore({ searchParams }: Pick<PageProps<"/events">, "searchParams">) {
  const filters = parseFilters(await searchParams);
  const [categories, { events, total }] = await Promise.all([getCategories(), searchEvents(filters)]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const tokens = activeFilters(filters, categories);

  return (
    <>
      <CategoryTabs filters={filters} categories={categories} />

      <div className="mt-8 grid gap-10 lg:grid-cols-[16rem_1fr] xl:gap-14">
        <aside className="hidden lg:block" aria-label="Filters">
          <div className="sticky top-24">
            <FiltersForm filters={filters} categories={categories} idPrefix="d" />
          </div>
        </aside>

        <section className="flex min-w-0 flex-col gap-6" aria-labelledby="results-heading">
          {/* Keeps the headings in order (page title, then this, then each event) for screen readers. */}
          <h2 id="results-heading" className="sr-only">
            Results
          </h2>
          <div className="flex flex-col gap-4">
            <QuickFilters filters={filters} />
            <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
              <p className="text-sm" aria-live="polite">
                <span className="font-semibold">{total === 1 ? "1 event" : `${total.toLocaleString("en-NG")} events`}</span>
                <span className="text-muted-foreground">
                  {" "}
                  · {filters.q ? "Best match first" : "Soonest first"}
                </span>
              </p>
              <FiltersSheet key={JSON.stringify(filters)} active={tokens.length}>
                <FiltersForm filters={filters} categories={categories} idPrefix="m" />
              </FiltersSheet>
            </div>
            {tokens.length > 0 && (
              <ul className="flex flex-wrap items-center gap-2" aria-label="Active filters">
                {tokens.map((token) => (
                  <li key={token.label}>
                    <Link
                      href={token.clearHref}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border bg-card pr-2 pl-3 text-sm hover:border-foreground/30"
                    >
                      {token.label}
                      <XIcon className="size-3.5 text-muted-foreground" aria-hidden />
                      <span className="sr-only">(remove)</span>
                    </Link>
                  </li>
                ))}
                <li>
                  <Link href="/events" className="px-2 text-sm font-medium underline underline-offset-4 hover:text-primary">
                    Clear all
                  </Link>
                </li>
              </ul>
            )}
          </div>

          {events.length === 0 ? (
            <EmptyState
              icon={SearchXIcon}
              title="No events match your search"
              action={
                <Button variant="outline" asChild>
                  <Link href="/events">See all events</Link>
                </Button>
              }
            >
              Try fewer filters, another date, or a nearby city.
            </EmptyState>
          ) : (
            <>
              <EventGrid events={events} columns={3} leadsPage />
              {pages > 1 && <Pagination filters={filters} pages={pages} />}
            </>
          )}
        </section>
      </div>
    </>
  );
}

// Categories as a scrollable row of tabs: the quickest way to browse without a search term.
function CategoryTabs({ filters, categories }: { filters: EventFilters; categories: Categories }) {
  const tab = (active: boolean) =>
    cn(
      "-mb-px inline-flex h-11 items-center border-b-2 text-sm whitespace-nowrap",
      active ? "border-foreground font-semibold" : "border-transparent text-muted-foreground hover:text-foreground",
    );
  return (
    <nav aria-label="Categories" className="no-scrollbar -mx-4 mt-8 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
      <ul className="flex gap-6">
        <li>
          <Link href={eventsHref({ ...filters, category: undefined, page: 1 })} aria-current={!filters.category ? "page" : undefined} className={tab(!filters.category)}>
            All events
          </Link>
        </li>
        {categories.map((category) => {
          const active = filters.category === category.slug;
          return (
            <li key={category.slug}>
              <Link
                href={eventsHref({ ...filters, category: category.slug, page: 1 })}
                aria-current={active ? "page" : undefined}
                className={tab(active)}
              >
                {category.name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

// One tap for the most common narrowing; tapping an active one turns it off.
function QuickFilters({ filters }: { filters: EventFilters }) {
  const chips = [
    ...(["today", "tomorrow", "weekend"] as const).map((when) => ({
      label: WHEN_OPTIONS[when],
      active: filters.when === when && !filters.date,
      href: eventsHref({ ...filters, when: filters.when === when ? undefined : when, date: undefined, page: 1 }),
    })),
    {
      label: "Free",
      active: filters.price === "free",
      href: eventsHref({ ...filters, price: filters.price === "free" ? undefined : "free", page: 1 }),
    },
    {
      label: "Online",
      active: filters.format === "online",
      href: eventsHref({ ...filters, format: filters.format === "online" ? undefined : "online", page: 1 }),
    },
  ];
  return (
    <ul className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0" aria-label="Quick filters">
      {chips.map((chip) => (
        <li key={chip.label} className="shrink-0">
          <Link
            href={chip.href}
            aria-current={chip.active ? "true" : undefined}
            className={cn(
              "inline-flex h-9 items-center rounded-md border px-3.5 text-sm font-medium transition-colors",
              chip.active ? "border-foreground bg-foreground text-background" : "bg-card hover:border-foreground/30",
            )}
          >
            {chip.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

// Each filter in use, with the link that removes just that one.
function activeFilters(filters: EventFilters, categories: Categories) {
  const tokens: { label: string; clearHref: string }[] = [];
  const without = (patch: Partial<EventFilters>) => eventsHref({ ...filters, ...patch, page: 1 });
  const naira = (value: number) => formatMoney(nairaToKobo(value));

  if (filters.q) tokens.push({ label: `“${filters.q}”`, clearHref: without({ q: undefined }) });
  if (filters.category) {
    const name = categories.find((c) => c.slug === filters.category)?.name ?? filters.category;
    tokens.push({ label: name, clearHref: without({ category: undefined }) });
  }
  if (filters.city) tokens.push({ label: filters.city, clearHref: without({ city: undefined }) });
  if (filters.state) tokens.push({ label: `${filters.state} State`, clearHref: without({ state: undefined }) });
  if (filters.date) tokens.push({ label: filters.date, clearHref: without({ date: undefined }) });
  else if (filters.when) tokens.push({ label: WHEN_OPTIONS[filters.when], clearHref: without({ when: undefined }) });
  if (filters.price) tokens.push({ label: filters.price === "free" ? "Free" : "Paid", clearHref: without({ price: undefined }) });
  if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
    const label =
      filters.minPrice !== undefined && filters.maxPrice !== undefined
        ? `${naira(filters.minPrice)}–${naira(filters.maxPrice)}`
        : filters.minPrice !== undefined
          ? `From ${naira(filters.minPrice)}`
          : `Up to ${naira(filters.maxPrice ?? 0)}`;
    tokens.push({ label, clearHref: without({ minPrice: undefined, maxPrice: undefined }) });
  }
  if (filters.format) tokens.push({ label: filters.format === "online" ? "Online" : "In person", clearHref: without({ format: undefined }) });
  return tokens;
}

function Pagination({ filters, pages }: { filters: EventFilters; pages: number }) {
  const { page } = filters;
  return (
    <nav aria-label="Pages" className="mt-6 flex items-center justify-between gap-4 border-t pt-6">
      {page > 1 ? (
        <Button variant="outline" asChild>
          <Link href={eventsHref({ ...filters, page: page - 1 })}>Previous</Link>
        </Button>
      ) : (
        <span />
      )}
      <span className="text-sm text-muted-foreground tabular-nums">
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

function ExploreSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading events">
      <Skeleton className="mt-8 h-11 w-full" />
      <div className="mt-8 grid gap-10 lg:grid-cols-[16rem_1fr] xl:gap-14">
        <Skeleton className="hidden h-144 lg:block" />
        <div className="flex flex-col gap-6">
          <Skeleton className="h-9 w-80" />
          <div className="grid gap-x-5 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="flex flex-col gap-3">
                <Skeleton className="aspect-video w-full" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-5 w-4/5" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
