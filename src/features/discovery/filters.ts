import { z } from "zod";

import { nairaToKobo } from "@/lib/money";

export const WHEN_OPTIONS = {
  today: "Today",
  tomorrow: "Tomorrow",
  weekend: "This weekend",
  week: "Next 7 days",
  month: "This month",
} as const;

export type When = keyof typeof WHEN_OPTIONS;

export const PAGE_SIZE = 12;
const MAX_PAGE = 50;

// URL values arrive as string | string[] | undefined. Anything malformed is dropped rather than
// rejected, so an edited or stale link still shows results instead of an error page.
const first = (value: unknown) => (Array.isArray(value) ? value[0] : value);
const text = (max: number) =>
  z.preprocess((v) => {
    const s = first(v);
    return typeof s === "string" && s.trim() ? s.trim() : undefined;
  }, z.string().max(max).optional().catch(undefined));
const choice = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess(first, z.enum(values).optional().catch(undefined));
const naira = z.preprocess(
  (v) => (first(v) === "" ? undefined : first(v)),
  z.coerce.number().int().min(0).max(100_000_000).optional().catch(undefined),
);

const filtersSchema = z.object({
  q: text(100),
  city: text(60),
  state: text(40),
  category: z.preprocess(first, z.string().regex(/^[a-z0-9-]{1,60}$/).optional().catch(undefined)),
  when: choice(Object.keys(WHEN_OPTIONS) as [When, ...When[]]),
  // A specific day (YYYY-MM-DD). Overrides `when`.
  date: z.preprocess(first, z.iso.date().optional().catch(undefined)),
  price: choice(["free", "paid"] as const),
  minPrice: naira,
  maxPrice: naira,
  format: choice(["physical", "online"] as const),
  page: z.preprocess(first, z.coerce.number().int().min(1).max(MAX_PAGE).catch(1).default(1)),
});

export type EventFilters = z.infer<typeof filtersSchema>;

export function parseFilters(searchParams: Record<string, string | string[] | undefined>): EventFilters {
  return filtersSchema.parse(searchParams);
}

// Prices in the URL are whole naira; queries compare kobo.
export function priceRangeKobo(filters: EventFilters) {
  return {
    min: filters.minPrice === undefined ? undefined : nairaToKobo(filters.minPrice),
    max: filters.maxPrice === undefined ? undefined : nairaToKobo(filters.maxPrice),
  };
}

// Builds a /events link, keeping only the filters that are set.
export function eventsHref(filters: Partial<EventFilters>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === "" || (key === "page" && value === 1)) continue;
    params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `/events?${query}` : "/events";
}

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
// Lagos is UTC+1 all year (no daylight saving), so a fixed offset is exact.
const LAGOS_OFFSET = HOUR;

// Midnight in Lagos, as a UTC instant, for the Lagos calendar day containing `instant`.
function lagosDayStart(instant: Date): Date {
  const local = new Date(instant.getTime() + LAGOS_OFFSET);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - LAGOS_OFFSET);
}

// The [start, end) window a date filter selects, in Lagos time. Events overlapping it match,
// so a festival that started yesterday still shows under "Today".
export function dateRange(filters: Pick<EventFilters, "when" | "date">, now: Date) {
  if (filters.date) {
    const start = new Date(`${filters.date}T00:00:00+01:00`);
    return { start, end: new Date(start.getTime() + DAY) };
  }
  if (!filters.when) return null;

  const today = lagosDayStart(now);
  const weekday = new Date(today.getTime() + LAGOS_OFFSET).getUTCDay(); // 0 = Sunday

  switch (filters.when) {
    case "today":
      return { start: today, end: new Date(today.getTime() + DAY) };
    case "tomorrow":
      return { start: new Date(today.getTime() + DAY), end: new Date(today.getTime() + 2 * DAY) };
    case "weekend": {
      // Saturday and Sunday. On a weekend day the range starts today.
      const daysToSaturday = weekday === 0 ? -1 : 6 - weekday;
      const saturday = new Date(today.getTime() + daysToSaturday * DAY);
      return { start: weekday === 0 ? today : saturday, end: new Date(saturday.getTime() + 2 * DAY) };
    }
    case "week":
      return { start: today, end: new Date(today.getTime() + 7 * DAY) };
    case "month": {
      const local = new Date(today.getTime() + LAGOS_OFFSET);
      const nextMonth = Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 1) - LAGOS_OFFSET;
      return { start: today, end: new Date(nextMonth) };
    }
  }
}
