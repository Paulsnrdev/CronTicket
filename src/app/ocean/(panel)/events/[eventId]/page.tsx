import { ArrowLeftIcon, EyeIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { ActionButton } from "@/components/shared/action-button";
import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { decideEventAction, setFeaturedAction } from "@/features/admin/actions";
import { ReasonForm } from "@/features/admin/components/reason-form";
import { getAdminEvent } from "@/features/admin/events";
import { REFUND_POLICIES } from "@/features/checkout/refund-policy";
import { EventStatusBadge } from "@/features/events/components/status-badge";
import { formatDate, formatEventRange, formatTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Event review" };

const VERIFICATION = { unverified: "not verified", pending: "verification pending", verified: "verified", rejected: "verification rejected" } as const;
const ACTION: Record<string, string> = {
  "event.submitted": "Submitted for review",
  "event.withdrawn": "Withdrawn from review",
  "event.approved": "Approved",
  "event.rejected": "Rejected",
  "event.suspended": "Suspended",
  "event.reinstated": "Reinstated",
  "event.featured": "Featured",
  "event.unfeatured": "No longer featured",
};

export default function AdminEventPage(props: PageProps<"/ocean/events/[eventId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AdminEvent params={props.params} />
    </Suspense>
  );
}

async function AdminEvent({ params }: Pick<PageProps<"/ocean/events/[eventId]">, "params">) {
  await requireArea("admin");
  const id = z.uuid().safeParse((await params).eventId);
  if (!id.success) notFound();
  const detail = await getAdminEvent(getDb(), id.data);
  if (!detail) notFound();
  const { event, organizer, tiers, history } = detail;
  const TZ = event.timezone;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Link href="/ocean/events" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        Events
      </Link>
      <div className="flex flex-col items-start gap-2">
        <EventStatusBadge status={event.status} endsAt={event.endsAt} />
        <h1 className="text-3xl font-bold break-words">{event.title}</h1>
        <p className="text-sm text-muted-foreground">
          By{" "}
          <Link href={`/ocean/users/${organizer.userId}`} className="underline-offset-4 hover:underline">
            {organizer.displayName}
          </Link>{" "}
          ({VERIFICATION[organizer.verificationStatus]})
        </p>
        {event.reviewNote && (event.status === "rejected" || event.status === "suspended") && (
          <p className="text-sm">
            <span className="font-semibold">Note to the organizer:</span> {event.reviewNote}
          </p>
        )}
      </div>

      <Button asChild variant="outline" className="self-start">
        <Link href={`/ocean/events/${event.id}/preview`}>
          <EyeIcon aria-hidden />
          See it as buyers would
        </Link>
      </Button>

      <dl className="grid gap-x-6 gap-y-3 rounded-2xl bg-card p-5 text-sm ring-1 ring-foreground/10 sm:grid-cols-[auto_1fr] sm:p-6">
        <dt className="text-muted-foreground">When</dt>
        <dd>{formatEventRange(event.startsAt, event.endsAt, TZ)}</dd>
        <dt className="text-muted-foreground">Where</dt>
        <dd>{event.format === "online" ? "Online" : [event.venueName, event.address, event.city, event.state].filter(Boolean).join(", ")}</dd>
        <dt className="text-muted-foreground">Fee</dt>
        <dd>{event.feeBearer === "buyer" ? "Buyers pay the CronTicket fee" : "Organizer pays the CronTicket fee"}</dd>
        <dt className="text-muted-foreground">Refunds</dt>
        <dd>{REFUND_POLICIES[event.refundPolicy].title}</dd>
        <dt className="text-muted-foreground">Age limit</dt>
        <dd>{event.minAge ? `${event.minAge}+ only` : "None"}</dd>
        <dt className="text-muted-foreground">Tickets</dt>
        <dd>
          {tiers.length === 0 ? (
            "None"
          ) : (
            <ul className="flex flex-col gap-1">
              {tiers.map((tier) => (
                <li key={tier.id}>
                  {tier.name} · {tier.priceMinor === 0 ? "Free" : formatMoney(tier.priceMinor)} · {tier.soldCount.toLocaleString("en-NG")} /{" "}
                  {tier.quantity.toLocaleString("en-NG")} sold{tier.visibility === "hidden" ? " · hidden" : ""}
                </li>
              ))}
            </ul>
          )}
        </dd>
      </dl>

      {event.status === "pending_review" && (
        <section className="flex flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6">
          <h2 className="text-lg font-semibold">Decision</h2>
          <ActionButton
            action={decideEventAction.bind(null, event.id, { action: "approve" })}
            label="Approve and publish"
            pendingLabel="Approving…"
            confirm="Approve this event? It goes live and tickets go on sale straight away."
            success="Approved. It's live and the organizer has been told."
          />
          <div className="border-t pt-4">
            <ReasonForm eventId={event.id} action="reject" />
          </div>
        </section>
      )}

      {event.status === "published" && (
        <section className="flex flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6">
          <h2 className="text-lg font-semibold">Homepage</h2>
          <ActionButton
            action={setFeaturedAction.bind(null, event.id, !event.isFeatured)}
            label={event.isFeatured ? "Stop featuring" : "Feature on the homepage"}
            pendingLabel="Saving…"
            variant="outline"
          />
          <h2 className="border-t pt-4 text-lg font-semibold">Suspend</h2>
          <p className="text-sm text-muted-foreground">For events that break the rules or look fraudulent. To remove one for good, suspend it.</p>
          <ReasonForm eventId={event.id} action="suspend" />
        </section>
      )}

      {event.status === "suspended" && (
        <section className="flex flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6">
          <h2 className="text-lg font-semibold">Reinstate</h2>
          <ActionButton
            action={decideEventAction.bind(null, event.id, { action: "reinstate" })}
            label="Reinstate"
            pendingLabel="Reinstating…"
            confirm="Put this event back on CronTicket and on sale?"
            variant="outline"
          />
        </section>
      )}

      {history.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">History</h2>
          <ul className="flex flex-col divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10 text-sm">
            {history.map((entry, index) => (
              <li key={index} className="flex flex-wrap justify-between gap-2 p-3">
                <span>
                  {ACTION[entry.action] ?? entry.action}
                  {typeof entry.metadata.reason === "string" && <span className="text-muted-foreground">: {entry.metadata.reason}</span>}
                </span>
                <span className="text-muted-foreground">
                  {formatDate(entry.createdAt, "Africa/Lagos")}, {formatTime(entry.createdAt, "Africa/Lagos")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
