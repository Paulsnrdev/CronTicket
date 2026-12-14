// Day-by-day series and axis maths for the analytics charts. Pure, so they're tested directly.

export const RANGES = ["7", "30", "90", "all"] as const;
export type Range = (typeof RANGES)[number];
export const RANGE_LABEL: Record<Range, string> = { "7": "7 days", "30": "30 days", "90": "90 days", all: "All time" };

const DAY_MS = 24 * 60 * 60 * 1000;

// Every YYYY-MM-DD from `from` to `to` inclusive. Calendar days, so no time zone is involved.
export function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += DAY_MS) {
    days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
}

// The first day a range covers, ending on `to`. "all" starts at the first sale (or `to`).
export function rangeStart(range: Range, to: string, firstSale: string | null): string {
  if (range === "all") return firstSale && firstSale < to ? firstSale : to;
  return new Date(Date.parse(`${to}T00:00:00Z`) - (Number(range) - 1) * DAY_MS).toISOString().slice(0, 10);
}

// Round axis ticks from 0 to just above the largest value: steps of 1, 2 or 5 × 10ⁿ.
export function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0];
  const rough = max / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? 10 * power;
  const ticks: number[] = [];
  for (let tick = 0; tick < max + step; tick += step) ticks.push(tick);
  return ticks;
}

// Orders per page view, as a percentage with one decimal; null without views.
export function conversionRate(orders: number, views: number): number | null {
  if (views === 0) return null;
  return Math.round((orders / views) * 1000) / 10;
}
