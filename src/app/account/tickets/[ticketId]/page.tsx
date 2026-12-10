import { ArrowLeftIcon, DownloadIcon, IdCardIcon, VideoIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { REFUND_POLICIES } from "@/features/checkout/refund-policy";
import { TicketQr } from "@/features/orders/components/ticket-qr";
import { getMyTicket } from "@/features/tickets/queries";
import { ticketStatusLabel } from "@/features/tickets/status";
import { formatEventRange } from "@/lib/dates";
import { env } from "@/lib/env";
import { signTicketToken } from "@/lib/ticket-token";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Your ticket" };

export default function TicketPage(props: PageProps<"/account/tickets/[ticketId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Ticket params={props.params} />
    </Suspense>
  );
}

async function Ticket({ params }: Pick<PageProps<"/account/tickets/[ticketId]">, "params">) {
  const user = await requireArea("account");
  const id = z.uuid().safeParse((await params).ticketId);
  if (!id.success) notFound();
  const ticket = await getMyTicket(getDb(), user.id, id.data);
  if (!ticket) notFound();

  const { event } = ticket;
  const status = ticketStatusLabel(ticket);
  const usable = ticket.status === "valid";
  const where = event.format === "online" ? "Online event" : [event.venueName, event.address, event.city].filter(Boolean).join(", ");

  return (
    <div className="flex flex-col gap-6">
      <Link href="/account/tickets" className="flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        My tickets
      </Link>

      <div className="grid gap-8 md:grid-cols-[minmax(0,20rem)_1fr]">
        <section aria-label="Ticket" className="flex flex-col items-center gap-3 rounded-xl bg-card p-6 ring-1 ring-foreground/10">
          {usable ? (
            <div className="w-full max-w-64">
              <TicketQr token={signTicketToken(ticket.id, ticket.tokenVersion, env().TICKET_SIGNING_SECRET)} label={`QR code for your ${ticket.tierName} ticket`} />
            </div>
          ) : (
            <p className="flex aspect-square w-full max-w-64 items-center justify-center rounded-md bg-muted font-semibold">{status}</p>
          )}
          <p className="font-mono text-2xl font-bold tracking-widest">{ticket.code}</p>
          <p className="font-semibold">{ticket.tierName}</p>
          {usable && status && <p className="text-sm text-muted-foreground">{status}</p>}
          {usable && (
            <Button asChild variant="outline" className="w-full">
              <a href={`/api/v1/tickets/${ticket.id}/pdf`} download>
                <DownloadIcon aria-hidden />
                Download PDF
              </a>
            </Button>
          )}
        </section>

        <div className="flex flex-col gap-6">
          <header className="flex flex-col gap-1">
            <h1 className="text-3xl font-bold">{event.title}</h1>
            <p className="text-muted-foreground">{formatEventRange(event.startsAt, event.endsAt, event.timezone)}</p>
            <p className="text-muted-foreground">{where}</p>
            <Link href={`/events/${event.slug}`} className="text-sm font-medium text-primary hover:underline">
              Event details
            </Link>
          </header>

          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Name on ticket</dt>
            <dd>{ticket.holderName}</dd>
            <dt className="text-muted-foreground">Order</dt>
            <dd className="font-mono">{ticket.orderReference}</dd>
          </dl>

          {usable && event.format === "online" && event.onlineUrl && (
            <p className="flex items-center gap-2 text-sm">
              <VideoIcon className="size-4" aria-hidden />
              <a href={event.onlineUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline">
                Join the event online
              </a>
            </p>
          )}

          <div className="flex flex-col gap-2 text-sm">
            {usable && <p>Show the QR code at the entrance, with your screen brightness up. It admits one person, once.</p>}
            {event.minAge && (
              <p className="flex gap-2">
                <IdCardIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                {event.minAge}+ only. You may be asked for ID at the door.
              </p>
            )}
            <p>
              <span className="font-semibold">{REFUND_POLICIES[ticket.refundPolicy].title}.</span>{" "}
              <span className="text-muted-foreground">{REFUND_POLICIES[ticket.refundPolicy].detail}</span>{" "}
              <Link href="/refund-policy" className="font-medium text-primary hover:underline">
                Refund policy
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
