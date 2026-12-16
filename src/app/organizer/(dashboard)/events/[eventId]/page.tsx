import { CodeIcon, InfoIcon, PencilIcon, ReceiptIcon, TagIcon, TicketIcon, WalletIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { PageSkeleton } from "@/components/shared/skeletons";
import { StatCard } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { eventSales } from "@/features/analytics/queries";
import { REFUND_POLICIES } from "@/features/checkout/refund-policy";
import { RepeatWeekly } from "@/features/events/components/repeat-weekly";
import { SoldBar } from "@/features/events/components/sold-bar";
import { EventStatusBadge } from "@/features/events/components/status-badge";
import { getOrganizerEvent, listSeriesEvents } from "@/features/events/queries";
import { EVENT_STATUS } from "@/features/events/status";
import { requireOrganizer } from "@/features/organizers/queries";
import { listEventPromoCodes } from "@/features/promo-codes/queries";
import { listEventTiers } from "@/features/ticket-tiers/queries";
import { EVENT_TIMEZONES, formatEventRange } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

export const metadata: Metadata = { title: "Event" };

const CARD = "flex flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6";

export default function EventPage(props: PageProps<"/organizer/events/[eventId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Event params={props.params} />
    </Suspense>
  );
}

async function Event({ params }: Pick<PageProps<"/organizer/events/[eventId]">, "params">) {
  const { organizer } = await requireOrganizer();
  const id = z.uuid().safeParse((await params).eventId);
  if (!id.success) notFound();
  const db = getDb();
  const [event, tiers, promos, sales] = await Promise.all([
    getOrganizerEvent(db, organizer.id, id.data),
    listEventTiers(db, organizer.id, id.data),
    listEventPromoCodes(db, organizer.id, id.data),
    eventSales(db, organizer.id, id.data),
  ]);
  if (!event) notFound();
  const promoCount = promos.length;
  const series = event.seriesId ? await listSeriesEvents(db, organizer.id, event.seriesId, event.id) : [];
  const editable = event.status === "draft" || event.status === "rejected" || event.status === "published";
  // Who pays the fee is fixed once tickets have sold (see LIVE_LOCKED).
  const feeLocked = event.status === "published" && tiers.some((tier) => tier.soldCount > 0);
  const timezone = EVENT_TIMEZONES.find((zone) => zone.value === event.timezone)?.label ?? event.timezone;
  const sold = tiers.reduce((sum, tier) => sum + tier.soldCount, 0);
  const capacity = tiers.reduce((sum, tier) => sum + tier.quantity, 0);
  // Before an event goes live there's nothing to count, and the status needs explaining.
  const live = event.status === "published";
  const showSales = live || sales.orders > 0;

  return (
    <div className="flex flex-col gap-6">
      {!live && (
        <div role="note" className="flex flex-col gap-3 rounded-2xl bg-card p-5 text-sm ring-1 ring-foreground/10">
          <p className="flex items-start gap-2">
            <InfoIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            {EVENT_STATUS[event.status].detail}
          </p>
          {event.reviewNote && (event.status === "rejected" || event.status === "suspended") && (
            <p className="rounded-xl border border-destructive/40 bg-destructive/5 p-4">
              <span className="font-semibold">Note from CronTicket:</span> {event.reviewNote}
            </p>
          )}
        </div>
      )}

      {showSales && (
        <dl className="grid gap-3 sm:grid-cols-3">
          <StatCard label="Your earnings" value={formatMoney(sales.netMinor)} icon={WalletIcon} />
          <StatCard
            label="Orders"
            value={sales.orders.toLocaleString("en-NG")}
            detail={sales.grossMinor > 0 ? `${formatMoney(sales.grossMinor)} in ticket sales` : undefined}
            icon={ReceiptIcon}
          />
          <div className="flex flex-col gap-1 rounded-2xl bg-card p-5 ring-1 ring-foreground/10">
            <dt className="flex items-center gap-2 text-sm text-muted-foreground">
              <TicketIcon className="size-4 text-primary" aria-hidden />
              Tickets sold
            </dt>
            <dd className="text-2xl font-bold tabular-nums">{sold.toLocaleString("en-NG")}</dd>
            <dd>
              <SoldBar sold={sold} capacity={capacity} />
            </dd>
          </div>
        </dl>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <section aria-labelledby="details" className={CARD}>
          <div className="flex items-center justify-between gap-4">
            <h2 id="details" className="text-lg font-semibold">
              Details
            </h2>
            {editable && (
              <Button asChild variant="outline" size="sm">
                <Link href={`/organizer/events/${event.id}/edit`}>
                  <PencilIcon aria-hidden />
                  Edit
                </Link>
              </Button>
            )}
          </div>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="text-muted-foreground">When</dt>
            <dd>
              {formatEventRange(event.startsAt, event.endsAt, event.timezone)}
              <span className="block text-muted-foreground">{timezone}</span>
            </dd>
            <dt className="text-muted-foreground">Where</dt>
            <dd>
              {event.format === "online"
                ? "Online"
                : [event.venueName, event.address, event.city, event.state].filter(Boolean).join(", ")}
            </dd>
            <dt className="text-muted-foreground">Fee</dt>
            <dd>
              {event.feeBearer === "buyer" ? "Buyers pay the CronTicket fee" : "You pay the CronTicket fee"}
              {editable && !feeLocked && (
                <Link href={`/organizer/events/${event.id}/edit?step=fees`} className="ml-2 font-medium text-primary hover:underline">
                  Change
                </Link>
              )}
              {feeLocked && <span className="block text-muted-foreground">Fixed: tickets have sold.</span>}
            </dd>
            <dt className="text-muted-foreground">Refunds</dt>
            <dd>{REFUND_POLICIES[event.refundPolicy].title}</dd>
            <dt className="text-muted-foreground">Age limit</dt>
            <dd>{event.minAge ? `${event.minAge}+ only` : "None"}</dd>
          </dl>
        </section>

        <section aria-labelledby="tickets" className={CARD}>
          <div className="flex items-center justify-between gap-4">
            <h2 id="tickets" className="text-lg font-semibold">
              Tickets
            </h2>
            <Button asChild variant="outline" size="sm">
              <Link href={`/organizer/events/${event.id}/tickets`}>
                <TicketIcon aria-hidden />
                {editable ? "Manage" : "View"}
              </Link>
            </Button>
          </div>
          {tiers.length === 0 ? (
            <p className="text-sm text-muted-foreground">No ticket types yet. Add at least one before you submit.</p>
          ) : (
            <ul className="flex flex-col gap-4 text-sm">
              {tiers.map((tier) => (
                <li key={tier.id} className="flex flex-col gap-1.5">
                  <span className="flex justify-between gap-4">
                    <span className="font-medium">{tier.name}</span>
                    <span className="tabular-nums">{tier.priceMinor === 0 ? "Free" : formatMoney(tier.priceMinor)}</span>
                  </span>
                  <SoldBar sold={tier.soldCount} capacity={tier.quantity} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <section aria-labelledby="promo-codes" className={`${CARD} flex-row items-start`}>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted" aria-hidden>
            <TagIcon className="size-5 text-primary" />
          </span>
          <div className="flex flex-1 flex-col items-start">
            <h2 id="promo-codes" className="text-lg font-semibold">
              Promo codes
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {promoCount === 0 ? "Discounts for fans, partners or groups." : `${promoCount} ${promoCount === 1 ? "code" : "codes"}`}
            </p>
            <Button asChild variant="outline" size="sm" className="mt-3">
              <Link href={`/organizer/events/${event.id}/promo-codes`}>Manage promo codes</Link>
            </Button>
          </div>
        </section>

        {event.status !== "cancelled" && (
          <section aria-labelledby="website" className={`${CARD} flex-row items-start`}>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted" aria-hidden>
              <CodeIcon className="size-5 text-primary" />
            </span>
            <div className="flex flex-1 flex-col items-start">
              <h2 id="website" className="text-lg font-semibold">
                Sell on your website
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">A ticket box for your own site, in two lines of code.</p>
              <Button asChild variant="outline" size="sm" className="mt-3">
                <Link href={`/organizer/events/${event.id}/embed`}>Get the code</Link>
              </Button>
            </div>
          </section>
        )}
      </div>

      {event.status !== "cancelled" && (
        <section aria-labelledby="repeat" className={CARD}>
          <div>
            <h2 id="repeat" className="text-lg font-semibold">
              Repeat weekly
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Copies this event and its ticket types to the same day and time in later weeks. Each copy is a draft you submit on its own.
            </p>
          </div>
          <RepeatWeekly eventId={event.id} />
          {series.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">Other dates</h3>
              <ul className="flex flex-col divide-y rounded-xl border text-sm">
                {series.map((date) => (
                  <li key={date.id}>
                    <Link
                      href={`/organizer/events/${date.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 hover:bg-muted"
                    >
                      {formatEventRange(date.startsAt, date.endsAt, date.timezone)}
                      <EventStatusBadge status={date.status} endsAt={date.endsAt} />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
