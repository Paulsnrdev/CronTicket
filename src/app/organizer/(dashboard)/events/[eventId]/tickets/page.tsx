import { ArrowLeftIcon, PencilIcon, PlusIcon, TicketIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { EmptyState } from "@/components/shared/empty-state";
import { ActionButton } from "@/components/shared/action-button";
import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { getOrganizerEvent } from "@/features/events/queries";
import { requireOrganizer } from "@/features/organizers/queries";
import { deleteTierAction } from "@/features/ticket-tiers/actions";
import { listEventTiers } from "@/features/ticket-tiers/queries";
import { formatDate, formatTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

export const metadata: Metadata = { title: "Tickets" };

const VISIBILITY = { public: "On sale to everyone", presale: "Presale (code needed)", hidden: "Hidden" } as const;

export default function TiersPage(props: PageProps<"/organizer/events/[eventId]/tickets">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Tiers params={props.params} />
    </Suspense>
  );
}

async function Tiers({ params }: Pick<PageProps<"/organizer/events/[eventId]/tickets">, "params">) {
  const { organizer } = await requireOrganizer();
  const id = z.uuid().safeParse((await params).eventId);
  if (!id.success) notFound();
  const db = getDb();
  const [event, tiers] = await Promise.all([getOrganizerEvent(db, organizer.id, id.data), listEventTiers(db, organizer.id, id.data)]);
  if (!event) notFound();
  const editable = event.status === "draft" || event.status === "rejected" || event.status === "published";
  const when = (date: Date) => `${formatDate(date, event.timezone)}, ${formatTime(date, event.timezone)}`;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Link href={`/organizer/events/${event.id}`} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        {event.title}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Tickets</h1>
        {editable && (
          <Button asChild>
            <Link href={`/organizer/events/${event.id}/tickets/new`}>
              <PlusIcon aria-hidden />
              Add ticket types
            </Link>
          </Button>
        )}
      </div>

      {tiers.length === 0 ? (
        <EmptyState icon={TicketIcon} title="No ticket types yet">
          Add at least one, e.g. Regular or VIP. Free tickets work too.
        </EmptyState>
      ) : (
        <ul className="flex flex-col divide-y rounded-xl border bg-card overflow-hidden">
          {tiers.map((tier) => (
            <li key={tier.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 flex-col gap-1 text-sm">
                <span className="text-base font-semibold">
                  {tier.name} · {tier.priceMinor === 0 ? "Free" : formatMoney(tier.priceMinor)}
                  {tier.ticketsPerUnit > 1 && <span className="font-normal text-muted-foreground"> for {tier.ticketsPerUnit} people</span>}
                </span>
                <span className="text-muted-foreground">
                  {tier.soldCount.toLocaleString("en-NG")} of {tier.quantity.toLocaleString("en-NG")} sold · {VISIBILITY[tier.visibility]} ·{" "}
                  {tier.minPerOrder === tier.maxPerOrder ? `${tier.minPerOrder} per order` : `${tier.minPerOrder}–${tier.maxPerOrder} per order`}
                </span>
                {(tier.salesStartAt || tier.salesEndAt) && (
                  <span className="text-muted-foreground">
                    {tier.salesStartAt && `From ${when(tier.salesStartAt)}`}
                    {tier.salesStartAt && tier.salesEndAt && " "}
                    {tier.salesEndAt && `until ${when(tier.salesEndAt)}`}
                  </span>
                )}
              </div>
              {editable && (
                <div className="flex shrink-0 gap-2">
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/organizer/events/${event.id}/tickets/${tier.id}`}>
                      <PencilIcon aria-hidden />
                      Edit
                    </Link>
                  </Button>
                  {tier.soldCount === 0 && (
                    <ActionButton
                      action={deleteTierAction.bind(null, tier.id)}
                      label="Delete"
                      pendingLabel="Deleting…"
                      confirm={`Delete ${tier.name}?`}
                      variant="outline"
                      size="sm"
                    />
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
