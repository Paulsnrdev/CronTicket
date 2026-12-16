import { BadgeCheckIcon, CalendarPlusIcon, ChevronRightIcon, CircleAlertIcon, ReceiptIcon, ScanLineIcon, TrendingUpIcon, WalletIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { DateTile } from "@/components/shared/date-tile";
import { PageSkeleton } from "@/components/shared/skeletons";
import { StatCard } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { salesByEvent } from "@/features/analytics/queries";
import { Countdown } from "@/features/discovery/components/countdown";
import { SoldBar } from "@/features/events/components/sold-bar";
import { EventStatusBadge } from "@/features/events/components/status-badge";
import { listOrganizerEvents } from "@/features/events/queries";
import { requireOrganizer } from "@/features/organizers/queries";
import { formatDate, formatEventRange } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

export const metadata: Metadata = { title: "Organizer dashboard" };

const VERIFICATION_COPY = {
  unverified: "Not verified yet. Send your ID to get verified before your first payout.",
  pending: "Your ID is being reviewed. We'll email you when it's done.",
  rejected: "Your verification wasn't approved. See why and send it again.",
} as const;

const CARD = "rounded-2xl bg-card ring-1 ring-foreground/10";

async function OrganizerDashboard() {
  const { organizer } = await requireOrganizer();
  const db = getDb();
  const [sales, events] = await Promise.all([salesByEvent(db, organizer.id), listOrganizerEvents(db, organizer.id)]);
  const totals = sales.reduce(
    (sum, event) => ({ netMinor: sum.netMinor + event.netMinor, grossMinor: sum.grossMinor + event.grossMinor, orders: sum.orders + event.orders }),
    { netMinor: 0, grossMinor: 0, orders: 0 },
  );
  const now = new Date();
  // Events come newest first, so the last one still running is the soonest.
  const next = events.filter((event) => event.status === "published" && event.endsAt >= now).at(-1);
  const status = organizer.verificationStatus;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-primary">Organizer</p>
          <h1 className="mt-1 flex items-center gap-2 text-3xl font-bold">
            {organizer.displayName}
            {status === "verified" && <BadgeCheckIcon className="size-6 shrink-0 text-primary" aria-label="Verified" />}
          </h1>
        </div>
        <Button asChild className="lg:hidden">
          <Link href="/organizer/events/new">
            <CalendarPlusIcon aria-hidden />
            New event
          </Link>
        </Button>
      </div>

      {status !== "verified" && (
        <div role="note" className={`flex flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:p-5 ${CARD}`}>
          <CircleAlertIcon className="size-5 shrink-0 text-primary" aria-hidden />
          <p className="min-w-0 flex-1 text-sm">{VERIFICATION_COPY[status]}</p>
          {status !== "pending" && (
            <Button asChild variant="outline" size="sm">
              <Link href="/organizer/profile#verification">Get verified</Link>
            </Button>
          )}
        </div>
      )}

      {events.length === 0 ? (
        <section className={`flex flex-col items-start gap-3 p-6 ${CARD}`}>
          <h2 className="text-xl font-bold">Create your first event</h2>
          <p className="max-w-md text-sm text-muted-foreground">
            It stays a private draft while you add details and tickets. Submit it for review when it&apos;s ready.
          </p>
          <Button asChild>
            <Link href="/organizer/events/new">
              <CalendarPlusIcon aria-hidden />
              New event
            </Link>
          </Button>
        </section>
      ) : (
        <>
          <dl className="grid gap-3 sm:grid-cols-3">
            <StatCard label="Your earnings" value={formatMoney(totals.netMinor)} detail="After CronTicket fees" icon={WalletIcon} />
            <StatCard label="Ticket sales" value={formatMoney(totals.grossMinor)} detail="After discounts" icon={TrendingUpIcon} />
            <StatCard label="Orders" value={totals.orders.toLocaleString("en-NG")} detail={`Across ${events.length} ${events.length === 1 ? "event" : "events"}`} icon={ReceiptIcon} />
          </dl>

          {next && (
            <section aria-labelledby="next-up" className={`flex flex-col gap-5 p-5 sm:p-6 ${CARD}`}>
              <p id="next-up" className="text-sm font-semibold text-primary">
                Next up
              </p>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 items-start gap-4">
                  <DateTile date={next.startsAt} timeZone={next.timezone} />
                  <div className="flex min-w-0 flex-col gap-1">
                    <Link href={`/organizer/events/${next.id}`} className="text-xl font-bold text-balance hover:underline">
                      {next.title}
                    </Link>
                    <p className="text-sm text-muted-foreground">
                      {formatEventRange(next.startsAt, next.endsAt, next.timezone)} · {next.format === "online" ? "Online" : next.city}
                    </p>
                  </div>
                </div>
                {next.capacity > 0 && <SoldBar sold={next.sold} capacity={next.capacity} className="sm:w-48 sm:shrink-0" />}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                <Countdown startsAt={next.startsAt.toISOString()} />
                <div className="flex flex-wrap gap-2">
                  <Button asChild variant="outline">
                    <Link href={`/scan/${next.id}`}>
                      <ScanLineIcon aria-hidden />
                      Open scanner
                    </Link>
                  </Button>
                  <Button asChild>
                    <Link href={`/organizer/events/${next.id}`}>Manage event</Link>
                  </Button>
                </div>
              </div>
            </section>
          )}

          <section aria-labelledby="sales" className="flex flex-col gap-3">
            <h2 id="sales" className="text-xl font-bold">
              Sales by event
            </h2>
            <ul className={`flex flex-col divide-y overflow-hidden ${CARD}`}>
              {sales.map((event) => (
                <li key={event.id}>
                  <Link
                    href={`/organizer/events/${event.id}/analytics`}
                    className="flex items-center gap-4 px-4 py-3.5 text-sm hover:bg-muted/50 sm:px-5"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="truncate font-medium">{event.title}</span>
                      <span className="flex flex-wrap items-center gap-2 text-muted-foreground">
                        {formatDate(event.startsAt, event.timezone)}
                        <EventStatusBadge status={event.status} endsAt={event.endsAt} />
                      </span>
                    </span>
                    <span className="text-right tabular-nums">
                      <span className="block font-semibold">{formatMoney(event.netMinor)}</span>
                      <span className="block text-muted-foreground">
                        {event.orders.toLocaleString("en-NG")} {event.orders === 1 ? "order" : "orders"}
                      </span>
                    </span>
                    <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      <section aria-labelledby="profile" className={`flex flex-col gap-4 p-5 sm:p-6 ${CARD}`}>
        <div className="flex items-center justify-between gap-4">
          <h2 id="profile" className="text-lg font-semibold">
            Your public profile
          </h2>
          <Button asChild variant="outline" size="sm">
            <Link href="/organizer/profile">Edit profile</Link>
          </Button>
        </div>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Page</dt>
          <dd>
            <Link href={`/organizers/${organizer.slug}`} className="font-medium text-primary hover:underline">
              /organizers/{organizer.slug}
            </Link>
          </dd>
          <dt className="text-muted-foreground">Contact email</dt>
          <dd className="break-all">{organizer.email}</dd>
          <dt className="text-muted-foreground">Phone</dt>
          <dd>{organizer.phone}</dd>
        </dl>
      </section>
    </div>
  );
}

// Reads the session behind its own boundary, so moving between pages in this area doesn't block.
export default function OrganizerDashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OrganizerDashboard />
    </Suspense>
  );
}
