import { CircleCheckIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";

import { PageSkeleton } from "@/components/shared/skeletons";
import { getDb } from "@/db";
import { attentionCounts, dailyPlatformSales, owedToOrganizers, PLATFORM_TZ, platformCounts, refundedSince } from "@/features/admin/overview";
import { ColumnChart } from "@/features/analytics/components/column-chart";
import { Stat } from "@/features/analytics/components/stat";
import { TableView } from "@/features/analytics/components/table-view";
import { daysBetween, RANGE_LABEL, RANGES, rangeStart } from "@/features/analytics/series";
import { utcToZonedInputs, zonedTimeToUtc } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Admin" };

const count = (n: number) => n.toLocaleString("en-NG");
const dayLabel = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", timeZone: "UTC" });

// Reads the session behind its own boundary, so moving between pages in this area doesn't block.
export default function AdminOverviewPage(props: PageProps<"/ocean">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AdminOverview searchParams={props.searchParams} />
    </Suspense>
  );
}

async function AdminOverview({ searchParams }: Pick<PageProps<"/ocean">, "searchParams">) {
  await requireArea("admin");
  const raw = (await searchParams).range;
  const range = z.enum(RANGES).catch("30").parse(Array.isArray(raw) ? raw[0] : raw);
  const db = getDb();
  const today = utcToZonedInputs(new Date(), PLATFORM_TZ).date;

  const daily = await dailyPlatformSales(db);
  const firstSale = [...daily.keys()].sort()[0] ?? null;
  const days = daysBetween(rangeStart(range, today, firstSale), today);
  const from = range === "all" ? null : zonedTimeToUtc(days[0], "00:00", PLATFORM_TZ);
  const [refunded, owed, attention, counts] = await Promise.all([refundedSince(db, from), owedToOrganizers(db), attentionCounts(db), platformCounts(db)]);

  const inRange = days.map((day) => ({ day, ...(daily.get(day) ?? { orders: 0, tickets: 0, grossMinor: 0, commissionMinor: 0 }) }));
  const totals = inRange.reduce(
    (sum, d) => ({ orders: sum.orders + d.orders, tickets: sum.tickets + d.tickets, grossMinor: sum.grossMinor + d.grossMinor, commissionMinor: sum.commissionMinor + d.commissionMinor }),
    { orders: 0, tickets: 0, grossMinor: 0, commissionMinor: 0 },
  );
  const columns = inRange.map((d) => {
    const label = dayLabel.format(new Date(`${d.day}T00:00:00Z`));
    return { day: d.day, label, value: d.grossMinor, detail: `${label} · ${formatMoney(d.commissionMinor)} commission · ${count(d.orders)} ${d.orders === 1 ? "order" : "orders"}` };
  });
  const period = range === "all" ? "Since the first sale" : `In the last ${RANGE_LABEL[range]}`;

  const queue = [
    { label: "Organizers waiting for verification", n: attention.organizersToVerify, href: "/ocean/verifications" },
    { label: "Events waiting for review", n: attention.eventsToReview, href: "/ocean/events" },
    { label: "Images waiting for review", n: attention.imagesToReview, href: "/ocean/images" },
    { label: "Payouts waiting for approval", n: attention.payoutsToApprove, href: "/ocean/payouts" },
    { label: "Approved payouts not sent", n: attention.payoutsToSend, href: "/ocean/payouts" },
    { label: "Payouts still sending", n: attention.payoutsSending, href: "/ocean/payouts" },
    { label: "Refund requests", n: attention.refundRequestsWaiting, href: "/ocean/refunds" },
    { label: "Refunds to check in Paystack", n: attention.refundsToCheck, href: "/ocean/refunds" },
    { label: "Orders needing review", n: attention.ordersToReview, href: "/ocean/transactions?view=review" },
  ];
  const waiting = queue.filter((item) => item.n > 0);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Platform overview</h1>
        <nav aria-label="Date range" className="flex gap-1 rounded-lg border bg-card p-1 text-sm">
          {RANGES.map((option) => (
            <Link
              key={option}
              href={option === "30" ? "/ocean" : `/ocean?range=${option}`}
              aria-current={option === range ? "page" : undefined}
              scroll={false}
              className={cn("inline-flex h-8 items-center rounded-md px-3", option === range ? "bg-foreground font-medium text-background" : "text-muted-foreground hover:text-foreground")}
            >
              {RANGE_LABEL[option]}
            </Link>
          ))}
        </nav>
      </div>

      <section aria-labelledby="attention" className="flex flex-col gap-3">
        <h2 id="attention" className="text-xl font-semibold">
          Needs attention
        </h2>
        {waiting.length === 0 ? (
          <p className="flex items-center gap-2 rounded-xl border border-success/30 bg-success/5 p-4 text-sm">
            <CircleCheckIcon className="size-4 text-success" aria-hidden />
            Nothing waiting.
          </p>
        ) : (
          <ul className="flex flex-col divide-y rounded-xl border bg-card overflow-hidden">
            {waiting.map((item) => (
              <li key={item.label}>
                <Link href={item.href} className="flex items-center justify-between gap-3 px-5 py-3.5 text-sm hover:bg-muted/50">
                  <span>{item.label}</span>
                  <span className="inline-flex min-w-7 justify-center rounded-sm bg-warning px-1.5 py-0.5 text-xs font-semibold text-warning-foreground tabular-nums">
                    {count(item.n)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="revenue" className="flex flex-col gap-1">
        <h2 id="revenue" className="text-sm text-muted-foreground">
          CronTicket commission
        </h2>
        <p className="text-5xl font-semibold tracking-tight tabular-nums">{formatMoney(totals.commissionMinor)}</p>
        <p className="text-sm text-muted-foreground">{period}, on Lagos time. Paid orders only; refunded orders drop out.</p>
      </section>

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat label="Gross ticket sales" value={formatMoney(totals.grossMinor)} note="After discounts" />
        <Stat label="Orders" value={count(totals.orders)} />
        <Stat label="Tickets sold" value={count(totals.tickets)} />
        <Stat label="Refunded to buyers" value={formatMoney(refunded)} note="Confirmed by Paystack" />
        <Stat label="Owed to organizers" value={formatMoney(owed)} note="Right now: not yet paid out, including requested payouts" />
      </dl>

      <section aria-labelledby="over-time" className="flex flex-col gap-4">
        <div>
          <h2 id="over-time" className="text-xl font-semibold">
            Sales over time
          </h2>
          <p className="text-sm text-muted-foreground">Gross ticket sales per day, on Lagos time.</p>
        </div>
        <div className="rounded-xl border p-4 pt-12 sm:p-6 sm:pt-12 bg-card">
          {totals.orders === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">No sales in this period.</p>
          ) : (
            <ColumnChart title="Gross ticket sales per day" columns={columns} money />
          )}
        </div>
        <TableView>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Gross sales</th>
              <th scope="col">Commission</th>
              <th scope="col">Orders</th>
              <th scope="col">Tickets</th>
            </tr>
          </thead>
          <tbody>
            {inRange
              .filter((d) => d.orders > 0)
              .reverse()
              .map((d) => (
                <tr key={d.day}>
                  <td>{dayLabel.format(new Date(`${d.day}T00:00:00Z`))}</td>
                  <td>{formatMoney(d.grossMinor)}</td>
                  <td>{formatMoney(d.commissionMinor)}</td>
                  <td>{count(d.orders)}</td>
                  <td>{count(d.tickets)}</td>
                </tr>
              ))}
          </tbody>
        </TableView>
      </section>

      <section aria-labelledby="platform" className="flex flex-col gap-3">
        <h2 id="platform" className="text-xl font-semibold">
          Platform
        </h2>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Accounts" value={count(counts.userCount)} />
          <Stat label="Organizers" value={count(counts.organizerCount)} />
          <Stat label="Live events" value={count(counts.liveEvents)} note="Published and not yet over" />
          <Stat label="Suspended accounts" value={count(counts.suspendedUsers)} />
        </dl>
      </section>
    </div>
  );
}
