import { ArrowLeftIcon, CircleCheckIcon, DownloadIcon, IdCardIcon, VideoIcon } from "lucide-react";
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
import { ResendVerification } from "@/features/auth/components/resend-verification";
import { getMyTicket, type MyTicket } from "@/features/tickets/queries";
import { ticketStatusLabel } from "@/features/tickets/status";
import { CancelTransferButton } from "@/features/transfers/components/transfer-buttons";
import { TransferForm } from "@/features/transfers/components/transfer-form";
import { getOpenTransfer } from "@/features/transfers/queries";
import { formatDate, formatEventRange, formatTime } from "@/lib/dates";
import { env } from "@/lib/env";
import { signTicketToken } from "@/lib/ticket-token";
import { requireArea, type CurrentUser } from "@/server/session";

export const metadata: Metadata = { title: "Your ticket" };

export default function TicketPage(props: PageProps<"/account/tickets/[ticketId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Ticket params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Ticket({ params, searchParams }: PageProps<"/account/tickets/[ticketId]">) {
  const user = await requireArea("account");
  const id = z.uuid().safeParse((await params).ticketId);
  if (!id.success) notFound();
  const db = getDb();
  const ticket = await getMyTicket(db, user.id, id.data);
  if (!ticket) notFound();
  const now = new Date();
  const openTransfer = await getOpenTransfer(db, user.id, ticket.id, now);
  const received = (await searchParams).received === "1";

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
      {received && (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-muted p-3 text-sm font-medium">
          <CircleCheckIcon className="size-4 text-primary" aria-hidden />
          This ticket is now yours, in your name.
        </p>
      )}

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

          <Transfer ticket={ticket} user={user} openTransfer={openTransfer} now={now} />
        </div>
      </div>
    </div>
  );
}

// Giving the ticket to someone else. The rules are enforced again by the server; this only
// decides what to show.
function Transfer({
  ticket,
  user,
  openTransfer,
  now,
}: {
  ticket: MyTicket;
  user: CurrentUser;
  openTransfer: Awaited<ReturnType<typeof getOpenTransfer>>;
  now: Date;
}) {
  const closed =
    ticket.status !== "valid"
      ? null
      : ticket.checkedInAt
        ? "This ticket has been used, so it can't be transferred."
        : ticket.event.startsAt <= now
          ? "Transfers close when the event starts."
          : undefined;
  if (closed === null) return null;

  return (
    <section aria-labelledby="transfer-heading" className="flex flex-col gap-3 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
      <h2 id="transfer-heading" className="text-lg font-bold">
        Give this ticket to someone
      </h2>
      {closed ? (
        <p className="text-sm text-muted-foreground">{closed}</p>
      ) : !user.emailVerified ? (
        <div className="flex flex-col items-start gap-3 text-sm">
          <p className="text-muted-foreground">Confirm your email address first, so we know transfers really come from you.</p>
          <ResendVerification email={user.email} />
        </div>
      ) : openTransfer ? (
        <div className="flex flex-col gap-3 text-sm">
          <p>
            Sent to <span className="font-semibold">{openTransfer.toEmail}</span>. It&apos;s yours until they accept; the link
            expires {formatDate(openTransfer.expiresAt, ticket.event.timezone)} at {formatTime(openTransfer.expiresAt, ticket.event.timezone)}.
          </p>
          <CancelTransferButton transferId={openTransfer.id} />
        </div>
      ) : (
        <TransferForm ticketId={ticket.id} />
      )}
    </section>
  );
}
