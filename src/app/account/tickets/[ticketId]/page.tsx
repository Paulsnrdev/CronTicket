import {
  ArrowLeftIcon,
  CalendarIcon,
  CircleCheckIcon,
  GlobeIcon,
  IdCardIcon,
  MapPinIcon,
  QrCodeIcon,
  ReceiptIcon,
  ReceiptTextIcon,
  VideoIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { REFUND_POLICIES } from "@/features/checkout/refund-policy";
import { ResendVerification } from "@/features/auth/components/resend-verification";
import { TicketPass } from "@/features/tickets/components/ticket-pass";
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
  const usable = ticket.status === "valid";
  const where = event.format === "online" ? "Online event" : [event.venueName, event.address, event.city].filter(Boolean).join(", ");

  return (
    <div className="flex flex-col gap-6">
      <Link href="/account/tickets" className="flex items-center gap-1.5 self-start text-sm font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        My tickets
      </Link>
      {received && (
        <p role="status" className="flex items-center gap-2 rounded-xl bg-card p-4 text-sm font-medium ring-1 ring-foreground/10">
          <CircleCheckIcon className="size-4 text-primary" aria-hidden />
          This ticket is now yours, in your name.
        </p>
      )}

      <div className="grid gap-8 md:grid-cols-[minmax(0,22rem)_1fr]">
        <TicketPass
          ticket={ticket}
          event={event}
          token={usable ? signTicketToken(ticket.id, ticket.tokenVersion, env().TICKET_SIGNING_SECRET) : null}
          status={ticketStatusLabel(ticket)}
          pdfUrl={`/api/v1/tickets/${ticket.id}/pdf`}
        />

        <div className="flex flex-col gap-6">
          <header className="flex flex-col gap-3">
            <h1 className="text-3xl font-bold text-balance">{event.title}</h1>
            <ul className="flex flex-col gap-2 text-sm">
              <li className="flex items-start gap-2">
                <CalendarIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                {formatEventRange(event.startsAt, event.endsAt, event.timezone)}
              </li>
              <li className="flex items-start gap-2">
                {event.format === "online" ? (
                  <GlobeIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                ) : (
                  <MapPinIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                )}
                {where}
              </li>
              <li className="flex items-start gap-2">
                <ReceiptIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <span>
                  Order <span className="font-mono">{ticket.orderReference}</span>
                </span>
              </li>
            </ul>
            <Link href={`/events/${event.slug}`} className="self-start text-sm font-medium text-primary hover:underline">
              Event details
            </Link>
          </header>

          {usable && event.format === "online" && event.onlineUrl && (
            <Button asChild className="self-start">
              <a href={event.onlineUrl} target="_blank" rel="noopener noreferrer">
                <VideoIcon aria-hidden />
                Join the event online
              </a>
            </Button>
          )}

          <ul className="flex flex-col gap-3 rounded-2xl bg-card p-5 text-sm ring-1 ring-foreground/10">
            {usable && (
              <li className="flex gap-2">
                <QrCodeIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                Show the QR code at the entrance, with your screen brightness up. It admits one person, once.
              </li>
            )}
            {event.minAge && (
              <li className="flex gap-2">
                <IdCardIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                {event.minAge}+ only. You may be asked for ID at the door.
              </li>
            )}
            <li className="flex gap-2">
              <ReceiptTextIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <span>
                <span className="font-semibold">{REFUND_POLICIES[ticket.refundPolicy].title}.</span>{" "}
                <span className="text-muted-foreground">{REFUND_POLICIES[ticket.refundPolicy].detail}</span>{" "}
                <Link href="/refund-policy" className="font-medium text-primary hover:underline">
                  Refund policy
                </Link>
              </span>
            </li>
          </ul>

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
    <section aria-labelledby="transfer-heading" className="flex flex-col gap-3 rounded-2xl bg-card p-5 ring-1 ring-foreground/10">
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
