import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { z } from "zod";

import { PageSkeleton } from "@/components/shared/skeletons";
import { getDb } from "@/db";
import { ColumnChart } from "@/features/analytics/components/column-chart";
import { dailySales, eventSales, salesByTier } from "@/features/analytics/queries";
import { conversionRate, daysBetween, RANGES, rangeStart, type Range } from "@/features/analytics/series";
import { dailyViews } from "@/features/analytics/views";
import { recentViews, retainedDays } from "@/features/discovery/views";
import { getOrganizerEvent } from "@/features/events/queries";
import { requireOrganizer } from "@/features/organizers/queries";
import { utcToZonedInputs } from "@/lib/dates";
import { logger } from "@/lib/logger";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Analytics" };

type Props = PageProps<"/organizer/events/[eventId]/analytics">;

const RANGE_LABEL: Record<Range, string> = { "7": "7 days", "30": "30 days", "90": "90 days", all: "All time" };
const dayLabel = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", timeZone: "UTC" });
const count = (n: number) => n.toLocaleString("en-NG");

export default function AnalyticsPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Analytics params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

// Views are counted in Redis; if it can't be reached the rest of the page still loads.
async function totalViews(eventId: string, now: Date): Promise<number | null> {
  try {
    const days = retainedDays(now);
    const views = await dailyViews(getDb(), eventId, days.at(-1) ?? "", await recentViews(eventId, now));
    return [...views.values()].reduce((sum, n) => sum + n, 0);
  } catch (error) {
    logger.warn("Page views unavailable for analytics", { eventId, error: String(error) });
    return null;
  }
}

async function Analytics({ params, searchParams }: Props) {
  const { organizer } = await requireOrganizer();
  const id = z.uuid().safeParse((await params).eventId);
  if (!id.success) notFound();
  const rawRange = (await searchParams).range;
  const range = z.enum(RANGES).catch("30").parse(Array.isArray(rawRange) ? rawRange[0] : rawRange);
  const db = getDb();
  const now = new Date();

  const event = await getOrganizerEvent(db, organizer.id, id.data);
  if (!event) notFound();
  const [sales, tiers, daily, views] = await Promise.all([
    eventSales(db, organizer.id, event.id),
    salesByTier(db, organizer.id, event.id),
    dailySales(db, organizer.id, event.id, event.timezone),
    totalViews(event.id, now),
  ]);

  // Sales stop when the event ends, so the chart does too.
  const end = utcToZonedInputs(event.endsAt < now ? event.endsAt : now, event.timezone).date;
  const firstSale = [...daily.keys()].sort()[0] ?? null;
  const columns = daysBetween(rangeStart(range, end, firstSale), end).map((day) => {
    const sold = daily.get(day);
    const label = dayLabel.format(new Date(`${day}T00:00:00Z`));
    return {
      day,
      label,
      value: sold?.grossMinor ?? 0,
      detail: `${label} · ${count(sold?.units ?? 0)} sold · ${count(sold?.orders ?? 0)} ${sold?.orders === 1 ? "order" : "orders"}`,
    };
  });
  const sold = tiers.reduce((sum, tier) => sum + tier.sold, 0);
  const complimentary = tiers.reduce((sum, tier) => sum + tier.complimentary, 0);
  const left = tiers.reduce((sum, tier) => sum + tier.left, 0);
  const conversion = views === null ? null : conversionRate(sales.orders, views);
  const topTier = Math.max(1, ...tiers.map((tier) => tier.revenueMinor));
  const absorbed = event.feeBearer === "organizer";

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <Link href={`/organizer/events/${event.id}`} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon className="size-4" aria-hidden />
          {event.title}
        </Link>
        <h1 className="text-3xl font-bold">Analytics</h1>
        <p className="text-sm text-muted-foreground">Paid orders only. Complimentary tickets are counted separately and carry no money.</p>
      </div>

      <section aria-labelledby="earnings" className="flex flex-col gap-1">
        <h2 id="earnings" className="text-sm text-muted-foreground">
          Your earnings
        </h2>
        <p className="text-5xl font-semibold">{formatMoney(sales.netMinor)}</p>
        <p className="text-sm text-muted-foreground">
          Ticket sales after discounts{absorbed ? ", less the CronTicket commission you cover" : ""}. Paid out from your wallet.
        </p>
      </section>

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Gross ticket sales" value={formatMoney(sales.grossMinor)} note={sales.discountMinor > 0 ? `After ${formatMoney(sales.discountMinor)} in discounts` : "After discounts"} />
        <Stat label="CronTicket commission" value={formatMoney(sales.commissionMinor)} note={absorbed ? "Covered by you" : "Paid by buyers"} />
        <Stat label="Processing fees" value={formatMoney(sales.processingMinor)} note="Paid by buyers, to Paystack" />
        <Stat label="Orders" value={count(sales.orders)} />
        <Stat label="Tickets sold" value={count(sold)} note={complimentary > 0 ? `Plus ${count(complimentary)} complimentary` : undefined} />
        <Stat label="Tickets left" value={count(left)} />
        <Stat label="Page views" value={views === null ? "—" : count(views)} note={views === null ? "Unavailable right now" : "One per visitor per day"} />
        <Stat label="Conversion" value={conversion === null ? "—" : `${conversion}%`} note="Orders per page view" />
      </dl>

      <section aria-labelledby="over-time" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="over-time" className="text-xl font-semibold">
              Sales over time
            </h2>
            <p className="text-sm text-muted-foreground">Gross ticket sales per day, on the event&apos;s clock.</p>
          </div>
          <nav aria-label="Date range" className="flex gap-1 rounded-lg border p-1 text-sm">
            {RANGES.map((option) => (
              <Link
                key={option}
                href={option === "30" ? "?" : `?range=${option}`}
                aria-current={option === range ? "page" : undefined}
                scroll={false}
                className={cn("rounded-md px-3 py-1", option === range ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}
              >
                {RANGE_LABEL[option]}
              </Link>
            ))}
          </nav>
        </div>
        <div className="rounded-xl border p-4 pt-12 sm:p-6 sm:pt-12">
          {sales.orders === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">No sales yet. They&apos;ll show here day by day.</p>
          ) : (
            <ColumnChart title="Gross ticket sales per day" columns={columns} money />
          )}
        </div>
        <TableView>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Gross sales</th>
              <th scope="col">Tickets</th>
              <th scope="col">Orders</th>
            </tr>
          </thead>
          <tbody>
            {columns
              .filter((column) => daily.has(column.day))
              .map((column) => {
                const day = daily.get(column.day);
                return (
                  <tr key={column.day}>
                    <td>{column.label}</td>
                    <td>{formatMoney(column.value)}</td>
                    <td>{count(day?.units ?? 0)}</td>
                    <td>{count(day?.orders ?? 0)}</td>
                  </tr>
                );
              })}
          </tbody>
        </TableView>
      </section>

      <section aria-labelledby="by-type" className="flex flex-col gap-4">
        <div>
          <h2 id="by-type" className="text-xl font-semibold">
            Sales by ticket type
          </h2>
          <p className="text-sm text-muted-foreground">Before order discounts.</p>
        </div>
        {tiers.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">No ticket types yet.</p>
        ) : (
          <ul className="flex flex-col gap-4 rounded-xl border p-4 sm:p-6">
            {tiers.map((tier) => (
              <li key={tier.tierId} className="grid gap-1 sm:grid-cols-[12rem_1fr] sm:items-center sm:gap-4">
                <div className="text-sm">
                  <span className="block font-medium">{tier.name}</span>
                  <span className="text-muted-foreground">
                    {count(tier.sold)} sold{tier.complimentary > 0 && ` · ${count(tier.complimentary)} complimentary`} · {count(tier.left)} left
                  </span>
                </div>
                <div className="flex w-full min-w-0 items-center gap-2">
                  {tier.revenueMinor > 0 && (
                    // Scaled within the room left after the value label, so lengths stay proportional.
                    <div className="h-5 shrink-0 rounded-r-sm bg-primary" style={{ width: `calc((100% - 7rem) * ${tier.revenueMinor / topTier})` }} aria-hidden />
                  )}
                  <span className="text-sm font-medium whitespace-nowrap tabular-nums">{formatMoney(tier.revenueMinor)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
        <TableView>
          <thead>
            <tr>
              <th scope="col">Ticket type</th>
              <th scope="col">Sales</th>
              <th scope="col">Sold</th>
              <th scope="col">Complimentary</th>
              <th scope="col">Left</th>
            </tr>
          </thead>
          <tbody>
            {tiers.map((tier) => (
              <tr key={tier.tierId}>
                <td>{tier.name}</td>
                <td>{formatMoney(tier.revenueMinor)}</td>
                <td>{count(tier.sold)}</td>
                <td>{count(tier.complimentary)}</td>
                <td>{count(tier.left)}</td>
              </tr>
            ))}
          </tbody>
        </TableView>
      </section>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold">{value}</dd>
      {note && <dd className="mt-0.5 text-xs text-muted-foreground">{note}</dd>}
    </div>
  );
}

// The chart's numbers as a table, for screen readers and anyone who wants exact figures.
function TableView({ children }: { children: ReactNode }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Show as a table</summary>
      <div className="mt-3 overflow-x-auto rounded-xl border">
        <table className="w-full text-left tabular-nums [&_td]:px-4 [&_td]:py-2 [&_th]:px-4 [&_th]:py-2 [&_th]:font-medium [&_thead]:bg-muted [&_tr]:border-b [&_tr:last-child]:border-0">
          {children}
        </table>
      </div>
    </details>
  );
}
