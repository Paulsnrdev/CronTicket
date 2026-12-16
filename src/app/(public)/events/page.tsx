import { SearchXIcon, XIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { cn } from "cn";
import { Suspense, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CategoryIcon } from "@/features/discovery/components/event-banner";
import { EventGrid, EventSection } from "@/features/discovery/components/event-grid";
import { FiltersForm } from "@/features/discovery/components/filters-form";
import { FiltersSheet } from "@/features/discovery/components/filters-sheet";
import { SearchForm } from "@/features/discovery/components/search-form";
import { eventsHref, PAGE_SIZE, parseFilters, WHEN_OPTIONS, type EventFilters, type When } from "@/features/discovery/filters";
import { getCategories, getUpcomingEvents, searchEvents } from "@/features/discovery/queries";
import { formatShortDate } from "@/lib/dates";
import { formatMoney, nairaToKobo } from "@/lib/money";

export const metadata: Metadata = {
  title: "Explore events",
  description: "Search concerts, parties, conferences, festivals and more across Nigeria. Filter by city, date, price and category.",
  alternates: { canonical: "/events" },
};

type Category = { slug: string; name: string };

export default function ExplorePage(props: PageProps<"/events">) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-extrabold sm:text-4xl">Explore events</h1>
      <p className="mt-2 text-muted-foreground">Concerts, parties, conferences and more across Nigeria.</p>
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
  const active = activeFilters(filters, categories);

  return (
    <>
      <div className="mt-6">
        <SearchForm defaults={{ q: filters.q, city: filters.city }} keep={otherFilters(filters)} idPrefix="explore" />
      </div>
      <QuickFilters filters={filters} categories={categories} />

      <div className="mt-8 grid gap-8 lg:grid-cols-4">
        <aside className="hidden lg:sticky lg:top-22 lg:block lg:self-start" aria-label="Filters">
          <div className="rounded-2xl bg-card p-5 ring-1 ring-foreground/10">
            <FiltersForm filters={filters} categories={categories} idPrefix="d" />
          </div>
        </aside>

        <section className="flex flex-col gap-4 lg:col-span-3" aria-labelledby="results-heading">
          {/* Keeps the headings in order (page title, then this, then each event) for screen readers. */}
          <h2 id="results-heading" className="sr-only">
            Results
          </h2>
          <div className="flex items-center justify-between gap-4">
            <p className="font-semibold" aria-live="polite">
              {total === 1 ? "1 event" : `${total.toLocaleString("en-NG")} events`}
            </p>
            <div className="lg:hidden">
              <FiltersSheet active={active.length}>
                <FiltersForm filters={filters} categories={categories} idPrefix="m" />
              </FiltersSheet>
            </div>
          </div>
          {active.length > 0 && <ActiveFilters active={active} />}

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
    </>
  );
}

// Every filter except the search bar's own fields, for the search bar to carry along.
const SEARCH_BAR_FIELDS = new Set(["q", "city", "page"]);

function otherFilters(filters: EventFilters): Record<string, string> {
  return Object.fromEntries(
    Object.entries(filters).flatMap(([name, value]) =>
      value === undefined || SEARCH_BAR_FIELDS.has(name) ? [] : [[name, String(value)]],
    ),
  );
}

// The filters in force, each with a link that drops it.
function activeFilters(filters: EventFilters, categories: Category[]) {
  const without = (patch: Partial<EventFilters>) => eventsHref({ ...filters, ...patch, page: 1 });
  const naira = (value: number) => formatMoney(nairaToKobo(value));
  const { q, city, state, category, when, date, price, minPrice, maxPrice, format } = filters;
  const list: { label: string; href: string }[] = [];

  if (q) list.push({ label: `“${q}”`, href: without({ q: undefined }) });
  if (city) list.push({ label: city, href: without({ city: undefined }) });
  if (state) list.push({ label: `${state} State`, href: without({ state: undefined }) });
  if (category) {
    list.push({ label: categories.find((c) => c.slug === category)?.name ?? category, href: without({ category: undefined }) });
  }
  if (date) {
    // Midday in Lagos, so the label names the chosen day whatever the server's clock.
    list.push({ label: formatShortDate(new Date(`${date}T12:00:00+01:00`), "Africa/Lagos"), href: without({ date: undefined }) });
  } else if (when) {
    list.push({ label: WHEN_OPTIONS[when], href: without({ when: undefined }) });
  }
  if (price) list.push({ label: price === "free" ? "Free" : "Paid", href: without({ price: undefined }) });
  if (minPrice !== undefined || maxPrice !== undefined) {
    const label =
      minPrice !== undefined && maxPrice !== undefined
        ? `${naira(minPrice)} – ${naira(maxPrice)}`
        : minPrice !== undefined
          ? `From ${naira(minPrice)}`
          : `Up to ${naira(maxPrice ?? 0)}`;
    list.push({ label, href: without({ minPrice: undefined, maxPrice: undefined }) });
  }
  if (format) list.push({ label: format === "online" ? "Online" : "In person", href: without({ format: undefined }) });
  return list;
}

function ActiveFilters({ active }: { active: { label: string; href: string }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-2" aria-label="Active filters">
      {active.map((filter) => (
        <li key={filter.label}>
          <Link
            href={filter.href}
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-muted pr-2.5 pl-3 text-sm font-medium hover:bg-accent"
          >
            {filter.label}
            <XIcon className="size-3.5" aria-hidden />
            <span className="sr-only">(remove)</span>
          </Link>
        </li>
      ))}
      <li>
        <Link href="/events" className="px-1 text-sm font-medium text-primary hover:underline">
          Clear all
        </Link>
      </li>
    </ul>
  );
}

// One-tap shortcuts for the commonest filters. Each toggles: tapping an active one removes it.
function QuickFilters({ filters, categories }: { filters: EventFilters; categories: Category[] }) {
  const href = (patch: Partial<EventFilters>) => eventsHref({ ...filters, ...patch, page: 1 });
  const whenChips = (Object.keys(WHEN_OPTIONS) as When[]).map((when) => {
    const on = filters.when === when && !filters.date;
    return { key: when, label: WHEN_OPTIONS[when], on, href: href(on ? { when: undefined } : { when, date: undefined }) };
  });
  const free = filters.price === "free";
  const online = filters.format === "online";

  return (
    <div className="mt-6 flex flex-col gap-3">
      <ChipRow label="Quick filters">
        {whenChips.map((chip) => (
          <Chip key={chip.key} href={chip.href} on={chip.on}>
            {chip.label}
          </Chip>
        ))}
        <Chip href={href({ price: free ? undefined : "free" })} on={free}>
          Free
        </Chip>
        <Chip href={href({ format: online ? undefined : "online" })} on={online}>
          Online
        </Chip>
      </ChipRow>
      <ChipRow label="Categories">
        {categories.map((category) => {
          const on = filters.category === category.slug;
          return (
            <Chip key={category.slug} href={href({ category: on ? undefined : category.slug })} on={on}>
              <CategoryIcon slug={category.slug} className={cn("size-4", on ? "text-background" : "text-primary")} />
              {category.name}
            </Chip>
          );
        })}
      </ChipRow>
    </div>
  );
}

// One sideways-scrolling row at every size, so the chips never push the results down. The fade
// at the right edge hints that there's more.
function ChipRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul
      aria-label={label}
      className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 mask-r-from-90% [scrollbar-width:thin] sm:mx-0 sm:px-0"
    >
      {children}
    </ul>
  );
}

function Chip({ href, on, children }: { href: string; on: boolean; children: ReactNode }) {
  return (
    <li className="shrink-0">
      <Link
        href={href}
        aria-current={on ? "true" : undefined}
        className={cn(
          "inline-flex h-9 items-center gap-2 rounded-full border px-4 text-sm font-medium whitespace-nowrap transition-colors",
          on ? "border-foreground bg-foreground text-background" : "bg-card hover:border-primary hover:text-primary",
        )}
      >
        {children}
      </Link>
    </li>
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

// Nothing matched: say so, then offer what's coming up anyway rather than a dead end.
async function NoResults() {
  const upcoming = await getUpcomingEvents();
  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col items-center gap-3 rounded-2xl bg-card px-6 py-12 text-center ring-1 ring-foreground/10">
        <span className="flex size-14 items-center justify-center rounded-full bg-muted">
          <SearchXIcon className="size-7 text-muted-foreground" aria-hidden />
        </span>
        <h3 className="text-lg font-semibold">No events match your search</h3>
        <p className="max-w-sm text-sm text-muted-foreground">Remove a filter above, try another date, or a nearby city.</p>
        <Button variant="outline" asChild>
          <Link href="/events">See all events</Link>
        </Button>
      </div>
      {upcoming.length > 0 && <EventSection title="Coming up soon" events={upcoming.slice(0, 3)} columns={3} />}
    </div>
  );
}

function ExploreSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading events">
      <Skeleton className="mt-6 h-15 rounded-2xl" />
      <div className="mt-6 flex gap-2 overflow-hidden">
        {Array.from({ length: 7 }, (_, i) => (
          <Skeleton key={i} className="h-9 w-28 shrink-0 rounded-full" />
        ))}
      </div>
      <div className="mt-8 grid gap-8 lg:grid-cols-4">
        <Skeleton className="hidden h-144 rounded-2xl lg:block" />
        <div className="grid gap-4 sm:grid-cols-2 lg:col-span-3 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-72" />
          ))}
        </div>
      </div>
    </div>
  );
}
