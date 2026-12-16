import { PencilIcon, PlusIcon, TicketIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { ActionButton } from "@/components/shared/action-button";
import { PageSkeleton } from "@/components/shared/skeletons";
import { StatusPill } from "@/components/shared/status-pill";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { SoldBar } from "@/features/events/components/sold-bar";
import { getOrganizerEvent } from "@/features/events/queries";
import { requireOrganizer } from "@/features/organizers/queries";
import { deleteTierAction } from "@/features/ticket-tiers/actions";
import { listEventTiers } from "@/features/ticket-tiers/queries";
import { formatDate, formatTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

export const metadata: Metadata = { title: "Tickets" };

const VISIBILITY = {
  public: { label: "On sale to everyone", tone: "success" },
  presale: { label: "Presale (code needed)", tone: "primary" },
  hidden: { label: "Hidden", tone: "muted" },
} as const;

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
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-xl font-bold">Ticket types</h2>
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
        <div className="flex flex-col items-center gap-1 rounded-2xl border border-dashed px-6 py-12 text-center">
          <TicketIcon className="mb-2 size-8 text-muted-foreground" aria-hidden />
          <p className="font-medium">No ticket types yet</p>
          <p className="text-sm text-muted-foreground">Add at least one, e.g. Regular or VIP. Free tickets work too.</p>
        </div>
      ) : (
        <ul className="flex flex-col divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
          {tiers.map((tier) => (
            <li key={tier.id} className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:gap-6">
              <div className="flex min-w-0 flex-1 flex-col gap-2 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-base font-semibold">{tier.name}</span>
                  <StatusPill tone={VISIBILITY[tier.visibility].tone}>{VISIBILITY[tier.visibility].label}</StatusPill>
                </div>
                <p>
                  <span className="text-lg font-bold tabular-nums">{tier.priceMinor === 0 ? "Free" : formatMoney(tier.priceMinor)}</span>
                  {tier.ticketsPerUnit > 1 && <span className="text-muted-foreground"> for {tier.ticketsPerUnit} people</span>}
                </p>
                <SoldBar sold={tier.soldCount} capacity={tier.quantity} className="max-w-sm" />
                <p className="text-muted-foreground">
                  {tier.minPerOrder === tier.maxPerOrder ? `${tier.minPerOrder} per order` : `${tier.minPerOrder}–${tier.maxPerOrder} per order`}
                  {tier.salesStartAt && ` · From ${when(tier.salesStartAt)}`}
                  {tier.salesEndAt && ` · Until ${when(tier.salesEndAt)}`}
                </p>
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
