import { ArrowLeftIcon, ChartColumnIcon, CodeIcon, EyeIcon, PencilIcon, ScanLineIcon, TagIcon, TicketIcon, UsersIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { ActionButton } from "@/components/shared/action-button";
import { PageSkeleton } from "@/components/shared/skeletons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { REFUND_POLICIES } from "@/features/checkout/refund-policy";
import { submitEventForReviewAction, withdrawEventFromReviewAction } from "@/features/events/actions";
import { RepeatWeekly } from "@/features/events/components/repeat-weekly";
import { EventStatusBadge } from "@/features/events/components/status-badge";
import { getOrganizerEvent, listSeriesEvents } from "@/features/events/queries";
import { EVENT_STATUS } from "@/features/events/status";
import { requireOrganizer } from "@/features/organizers/queries";
import { listEventPromoCodes } from "@/features/promo-codes/queries";
import { listEventTiers } from "@/features/ticket-tiers/queries";
import { EVENT_TIMEZONES, formatEventRange } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

export const metadata: Metadata = { title: "Event" };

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
  const [event, tiers, promos] = await Promise.all([
    getOrganizerEvent(db, organizer.id, id.data),
    listEventTiers(db, organizer.id, id.data),
    listEventPromoCodes(db, organizer.id, id.data),
  ]);
  if (!event) notFound();
  const promoCount = promos.length;
  const series = event.seriesId ? await listSeriesEvents(db, organizer.id, event.seriesId, event.id) : [];
  const editable = event.status === "draft" || event.status === "rejected" || event.status === "published";
  const canSubmit = event.status === "draft" || event.status === "rejected";
  // Who pays the fee is fixed once tickets have sold (see LIVE_LOCKED).
  const feeLocked = event.status === "published" && tiers.some((tier) => tier.soldCount > 0);
  const timezone = EVENT_TIMEZONES.find((zone) => zone.value === event.timezone)?.label ?? event.timezone;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Link href="/organizer/events" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        Your events
      </Link>
      <div className="flex flex-col gap-2">
        <EventStatusBadge status={event.status} />
        <h1 className="text-2xl font-semibold text-balance sm:text-3xl">{event.title}</h1>
        <p className="text-sm text-muted-foreground">{EVENT_STATUS[event.status].detail}</p>
        {event.reviewNote && (event.status === "rejected" || event.status === "suspended") && (
          <Alert variant="destructive" role="note" className="mt-2">
            <AlertTitle>Note from CronTicket</AlertTitle>
            <AlertDescription>{event.reviewNote}</AlertDescription>
          </Alert>
        )}
      </div>

      <div className="flex flex-wrap items-start gap-3">
        <Button asChild variant="outline">
          <Link href={`/organizer/events/${event.id}/preview`}>
            <EyeIcon aria-hidden />
            Preview
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link href={`/organizer/events/${event.id}/attendees`}>
            <UsersIcon aria-hidden />
            Attendees
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link href={`/organizer/events/${event.id}/analytics`}>
            <ChartColumnIcon aria-hidden />
            Analytics
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link href={`/organizer/events/${event.id}/scanners`}>
            <ScanLineIcon aria-hidden />
            Scanners
          </Link>
        </Button>
        {event.status === "published" && (
          <Button asChild variant="outline">
            <Link href={`/scan/${event.id}`}>
              <ScanLineIcon aria-hidden />
              Open scanner
            </Link>
          </Button>
        )}
        {canSubmit && (
          <ActionButton
            action={submitEventForReviewAction.bind(null, event.id)}
            label="Submit for review"
            pendingLabel="Submitting…"
            success="Submitted. We'll email you once it's reviewed."
          />
        )}
        {event.status === "pending_review" && (
          <ActionButton
            action={withdrawEventFromReviewAction.bind(null, event.id)}
            label="Withdraw to edit"
            pendingLabel="Withdrawing…"
            confirm="Withdraw this event from review? You'll need to submit it again."
            variant="outline"
          />
        )}
      </div>

      <section className="flex flex-col gap-4 rounded-xl border p-4 sm:p-6 bg-card">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl font-semibold">Details</h2>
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

      <section className="flex flex-col gap-4 rounded-xl border p-4 sm:p-6 bg-card">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl font-semibold">Tickets</h2>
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
          <ul className="flex flex-col gap-2 text-sm">
            {tiers.map((tier) => (
              <li key={tier.id} className="flex flex-wrap justify-between gap-x-4">
                <span className="font-medium">
                  {tier.name} · {tier.priceMinor === 0 ? "Free" : formatMoney(tier.priceMinor)}
                </span>
                <span className="text-muted-foreground">
                  {tier.soldCount.toLocaleString("en-NG")} / {tier.quantity.toLocaleString("en-NG")} sold
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex items-center justify-between gap-4 rounded-xl border p-4 sm:p-6 bg-card">
        <div>
          <h2 className="text-xl font-semibold">Promo codes</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {promoCount === 0 ? "Discounts for fans, partners or groups." : `${promoCount} ${promoCount === 1 ? "code" : "codes"}`}
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={`/organizer/events/${event.id}/promo-codes`}>
            <TagIcon aria-hidden />
            Manage
          </Link>
        </Button>
      </section>

      {event.status !== "cancelled" && (
        <section className="flex items-center justify-between gap-4 rounded-xl border p-4 sm:p-6 bg-card">
          <div>
            <h2 className="text-xl font-semibold">Sell on your website</h2>
            <p className="mt-1 text-sm text-muted-foreground">A ticket box for your own site, in two lines of code.</p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href={`/organizer/events/${event.id}/embed`}>
              <CodeIcon aria-hidden />
              Get the code
            </Link>
          </Button>
        </section>
      )}

      {event.status !== "cancelled" && (
        <section className="flex flex-col gap-4 rounded-xl border p-4 sm:p-6 bg-card">
          <div>
            <h2 className="text-xl font-semibold">Repeat weekly</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Copies this event and its ticket types to the same day and time in later weeks. Each copy is a draft you submit on its own.
            </p>
          </div>
          <RepeatWeekly eventId={event.id} />
          {series.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">Other dates</h3>
              <ul className="flex flex-col divide-y rounded-lg border text-sm">
                {series.map((date) => (
                  <li key={date.id}>
                    <Link
                      href={`/organizer/events/${date.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 hover:bg-muted"
                    >
                      {formatEventRange(date.startsAt, date.endsAt, date.timezone)}
                      <EventStatusBadge status={date.status} />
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
