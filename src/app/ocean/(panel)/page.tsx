import {
  BadgeCheckIcon,
  BanIcon,
  CalendarDaysIcon,
  CircleCheckIcon,
  ImageIcon,
  ReceiptIcon,
  SendIcon,
  TrendingUpIcon,
  Undo2Icon,
  UsersIcon,
  WalletIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";

import { PageSkeleton } from "@/components/shared/skeletons";
import { StatCard } from "@/components/shared/stat-card";
import { getDb } from "@/db";
import { attentionCounts, dailyPlatformSales, owedToOrganizers, PLATFORM_TZ, platformCounts, refundedSince } from "@/features/admin/overview";
import { ColumnChart } from "@/features/analytics/components/column-chart";
import { RangeNav } from "@/features/analytics/components/range-nav";
import { TableView } from "@/features/analytics/components/table-view";
import { daysBetween, RANGE_LABEL, RANGES, rangeStart } from "@/features/analytics/series";
import { utcToZonedInputs, zonedTimeToUtc } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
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
    { label: "Organizers waiting for verification", n: attention.organizersToVerify, href: "/ocean/verifications", icon: BadgeCheckIcon },
    { label: "Events waiting for review", n: attention.eventsToReview, href: "/ocean/events", icon: CalendarDaysIcon },
    { label: "Images waiting for review", n: attention.imagesToReview, href: "/ocean/images", icon: ImageIcon },
    { label: "Payouts waiting for approval", n: attention.payoutsToApprove, href: "/ocean/payouts", icon: SendIcon },
    { label: "Approved payouts not sent", n: attention.payoutsToSend, href: "/ocean/payouts", icon: SendIcon },
    { label: "Payouts still sending", n: attention.payoutsSending, href: "/ocean/payouts", icon: SendIcon },
    { label: "Refund requests", n: attention.refundRequestsWaiting, href: "/ocean/refunds", icon: Undo2Icon },
    { label: "Refunds to check in Paystack", n: attention.refundsToCheck, href: "/ocean/refunds", icon: Undo2Icon },
    { label: "Orders needing review", n: attention.ordersToReview, href: "/ocean/transactions?view=review", icon: ReceiptIcon },
  ];
  const waiting = queue.filter((item) => item.n > 0);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold">Platform overview</h1>
        <RangeNav current={range} base="/ocean" />
      </div>

      <section aria-labelledby="attention" className="flex flex-col gap-3">
        <h2 id="attention" className="text-lg font-semibold">
          Needs attention
        </h2>
        {waiting.length === 0 ? (
          <p className="flex items-center gap-2 rounded-2xl bg-card p-5 text-sm text-muted-foreground ring-1 ring-foreground/10">
            <CircleCheckIcon className="size-5 text-success" aria-hidden />
            Nothing waiting.
          </p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {waiting.map(({ label, n, href, icon: Icon }) => (
              <li key={label}>
                <Link
                  href={href}
                  className="flex h-full items-center gap-3 rounded-2xl bg-card p-4 text-sm ring-1 ring-foreground/10 transition-shadow hover:shadow-md"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted" aria-hidden>
                    <Icon className="size-5 text-primary" />
                  </span>
                  <span className="min-w-0 flex-1 font-medium">{label}</span>
                  <span className="rounded-full bg-foreground px-2.5 py-0.5 text-sm font-semibold text-background tabular-nums">{count(n)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-3 md:grid-cols-2">
        <section aria-labelledby="revenue" className="flex flex-col gap-1 rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6">
          <h2 id="revenue" className="flex items-center gap-2 text-sm text-muted-foreground">
            <TrendingUpIcon className="size-4 text-primary" aria-hidden />
            CronTicket commission
          </h2>
          <p className="text-4xl font-bold tabular-nums">{formatMoney(totals.commissionMinor)}</p>
          <p className="text-sm text-muted-foreground">{period}, on Lagos time. Paid orders only; refunded orders drop out.</p>
        </section>
        <section aria-labelledby="owed" className="flex flex-col gap-1 rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6">
          <h2 id="owed" className="flex items-center gap-2 text-sm text-muted-foreground">
            <WalletIcon className="size-4 text-primary" aria-hidden />
            Owed to organizers
          </h2>
          <p className="text-4xl font-bold tabular-nums">{formatMoney(owed)}</p>
          <p className="text-sm text-muted-foreground">Right now: not yet paid out, including requested payouts.</p>
        </section>
      </div>

      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard label="Gross ticket sales" value={formatMoney(totals.grossMinor)} detail="After discounts" />
        <StatCard label="Orders" value={count(totals.orders)} />
        <StatCard label="Tickets sold" value={count(totals.tickets)} />
        <StatCard label="Refunded to buyers" value={formatMoney(refunded)} detail="Confirmed by Paystack" />
      </dl>

      <section aria-labelledby="over-time" className="flex flex-col gap-4">
        <div>
          <h2 id="over-time" className="text-lg font-semibold">
            Sales over time
          </h2>
          <p className="text-sm text-muted-foreground">Gross ticket sales per day, on Lagos time.</p>
        </div>
        <div className="rounded-2xl bg-card p-4 pt-12 ring-1 ring-foreground/10 sm:p-6 sm:pt-12">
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
        <h2 id="platform" className="text-lg font-semibold">
          Platform
        </h2>
        <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <StatCard label="Accounts" value={count(counts.userCount)} icon={UsersIcon} />
          <StatCard label="Organizers" value={count(counts.organizerCount)} icon={BadgeCheckIcon} />
          <StatCard label="Live events" value={count(counts.liveEvents)} detail="Published and not yet over" icon={CalendarDaysIcon} />
          <StatCard label="Suspended accounts" value={count(counts.suspendedUsers)} icon={BanIcon} />
        </dl>
      </section>
    </div>
  );
}
