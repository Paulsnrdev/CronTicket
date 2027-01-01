import { ArrowLeftIcon, EyeIcon, PencilIcon, ScanLineIcon } from "lucide-react";
import Link from "next/link";

import { ActionButton } from "@/components/shared/action-button";
import { DateTile } from "@/components/shared/date-tile";
import { SectionNav } from "@/components/shared/section-nav";
import { Button } from "@/components/ui/button";
import { formatEventRange } from "@/lib/dates";

import { submitEventForReviewAction, withdrawEventFromReviewAction } from "../actions";
import type { EVENT_STATUS } from "../status";
import { DeleteDraftButton } from "./delete-draft-button";
import { EventStatusBadge } from "./status-badge";

type HeaderEvent = {
  id: string;
  title: string;
  status: keyof typeof EVENT_STATUS;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  format: string;
  city: string | null;
};

// Shown above every page of one event: what it is, what to do next, and its sections.
export function EventHeader({ event }: { event: HeaderEvent }) {
  const base = `/organizer/events/${event.id}`;
  const editable = event.status === "draft" || event.status === "rejected" || event.status === "published";
  const canSubmit = event.status === "draft" || event.status === "rejected";

  return (
    <header className="flex flex-col gap-5">
      <Link href="/organizer/events" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        All events
      </Link>

      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <DateTile date={event.startsAt} timeZone={event.timezone} />
          <div className="flex min-w-0 flex-col items-start gap-1.5">
            <EventStatusBadge status={event.status} endsAt={event.endsAt} />
            <h1 className="text-2xl font-bold text-balance sm:text-3xl">{event.title}</h1>
            <p className="text-sm text-muted-foreground">
              {formatEventRange(event.startsAt, event.endsAt, event.timezone)} · {event.format === "online" ? "Online" : event.city}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-start gap-2 xl:shrink-0 xl:justify-end">
          <Button asChild variant="outline" size="sm">
            <Link href={`${base}/preview`}>
              <EyeIcon aria-hidden />
              Preview
            </Link>
          </Button>
          {editable && (
            <Button asChild variant="outline" size="sm">
              <Link href={`${base}/edit`}>
                <PencilIcon aria-hidden />
                Edit
              </Link>
            </Button>
          )}
          {event.status === "published" && (
            <Button asChild variant="outline" size="sm">
              <Link href={`/scan/${event.id}`}>
                <ScanLineIcon aria-hidden />
                Open scanner
              </Link>
            </Button>
          )}
          {canSubmit && (
            <>
              <ActionButton
                action={submitEventForReviewAction.bind(null, event.id)}
                label="Publish event"
                pendingLabel="Publishing…"
                success="Your event is live!"
                size="sm"
              />
              <DeleteDraftButton eventId={event.id} />
            </>
          )}
          {event.status === "pending_review" && (
            <ActionButton
              action={withdrawEventFromReviewAction.bind(null, event.id)}
              label="Withdraw to edit"
              pendingLabel="Withdrawing…"
              confirm="Withdraw this event from review? You'll need to submit it again."
              variant="outline"
              size="sm"
            />
          )}
        </div>
      </div>

      <SectionNav
        label="Event"
        links={[
          { href: base, label: "Overview" },
          { href: `${base}/tickets`, label: "Tickets" },
          { href: `${base}/attendees`, label: "Attendees" },
          { href: `${base}/analytics`, label: "Analytics" },
          { href: `${base}/promo-codes`, label: "Promo codes" },
          { href: `${base}/scanners`, label: "Scanners" },
          { href: `${base}/embed`, label: "Website" },
        ]}
      />
    </header>
  );
}
