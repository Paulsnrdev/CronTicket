import { ArrowDownLeftIcon, ArrowUpRightIcon, ChevronRightIcon, TicketIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { PageSkeleton } from "@/components/shared/skeletons";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { EventBanner } from "@/features/discovery/components/event-banner";
import { ticketStatusLabel } from "@/features/tickets/status";
import { listMyTickets } from "@/features/tickets/queries";
import { listTransferHistory, type TransferHistoryItem } from "@/features/transfers/queries";
import { formatDate, formatEventRange } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "My tickets" };

export default function TicketsPage(props: PageProps<"/account/tickets">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Tickets searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Tickets({ searchParams }: Pick<PageProps<"/account/tickets">, "searchParams">) {
  const user = await requireArea("account");
  const requested = (await searchParams).view;
  const view = requested === "past" || requested === "transfers" ? requested : "upcoming";
  const now = new Date();
  const db = getDb();

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="My tickets"
        description="Open a ticket to show its QR code at the entrance."
        actions={
        <nav aria-label="Which tickets" className="flex gap-1 rounded-lg bg-muted p-1 text-sm font-medium">
          {(["upcoming", "past", "transfers"] as const).map((option) => (
            <Link
              key={option}
              href={option === "upcoming" ? "/account/tickets" : `/account/tickets?view=${option}`}
              aria-current={view === option ? "page" : undefined}
              className={cn(
                "inline-flex h-9 items-center rounded-md px-3.5 capitalize",
                view === option ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {option}
            </Link>
          ))}
        </nav>
        }
      />

      {view === "transfers" ? (
        <TransferHistory items={await listTransferHistory(db, user.id, now)} />
      ) : (
        <TicketGroups groups={await listMyTickets(db, user.id, view, now)} view={view} />
      )}
    </div>
  );
}

function TicketGroups({ groups, view }: { groups: Awaited<ReturnType<typeof listMyTickets>>; view: "upcoming" | "past" }) {
  return groups.length === 0 ? (
    <Empty view={view} />
  ) : (
    <ul className="flex flex-col gap-5">
      {groups.map(({ event, tickets }) => (
        <li key={event.id} className="panel overflow-hidden">
          <div className="flex items-center gap-4 border-b p-4 sm:p-5">
            <div className="hidden w-28 shrink-0 overflow-hidden rounded-sm sm:block">
              <EventBanner bannerUrl={event.bannerUrl} categorySlug="" sizes="112px" className="aspect-video" />
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <Link href={`/events/${event.slug}`} className="text-lg leading-snug font-semibold hover:underline">
                {event.title}
              </Link>
              <p className="text-sm text-muted-foreground">
                {formatEventRange(event.startsAt, event.endsAt, event.timezone)} ·{" "}
                {event.format === "online" ? "Online" : [event.venueName, event.city].filter(Boolean).join(", ")}
              </p>
            </div>
          </div>
          <ul className="divide-y">
            {tickets.map((ticket) => {
              const status = ticketStatusLabel(ticket);
              return (
                <li key={ticket.id}>
                  <Link href={`/account/tickets/${ticket.id}`} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-muted/50 sm:px-5">
                    <TicketIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="flex-1 text-sm">
                      <span className="font-medium">{ticket.tierName}</span>{" "}
                      <span className="font-mono text-muted-foreground">{ticket.code}</span>
                    </span>
                    {status && <StatusBadge tone={status === "Checked in" ? "success" : "neutral"}>{status}</StatusBadge>}
                    <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden />
                    <span className="sr-only">Show ticket</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ul>
  );
}

const TRANSFER_STATUS = { pending: "Waiting to be accepted", accepted: "Accepted", cancelled: "Cancelled", expired: "Expired" };

function TransferHistory({ items }: { items: TransferHistoryItem[] }) {
  if (items.length === 0) {
    return (
      <EmptyState title="No transfers yet">To give a ticket to someone, open it and use &ldquo;Give this ticket to someone&rdquo;.</EmptyState>
    );
  }
  return (
    <ul className="panel divide-y">
      {items.map((item) => (
        <li key={item.id} className="flex items-start gap-3 p-4 text-sm">
          {item.direction === "sent" ? (
            <ArrowUpRightIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Sent" />
          ) : (
            <ArrowDownLeftIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-label="Received" />
          )}
          <div className="flex flex-1 flex-col gap-0.5">
            <p>
              <span className="font-medium">{item.tierName}</span> ·{" "}
              <Link href={`/events/${item.event.slug}`} className="hover:underline">
                {item.event.title}
              </Link>
            </p>
            <p className="text-muted-foreground">
              {item.direction === "sent" ? `To ${item.toEmail}` : `From ${item.senderName ?? "a former account"}`} ·{" "}
              {formatDate(item.acceptedAt ?? item.createdAt, item.event.timezone)}
            </p>
          </div>
          <StatusBadge tone={item.status === "accepted" ? "success" : item.status === "pending" ? "warning" : "neutral"}>{TRANSFER_STATUS[item.status]}</StatusBadge>
        </li>
      ))}
    </ul>
  );
}

function Empty({ view }: { view: "upcoming" | "past" }) {
  return (
    <EmptyState
      icon={TicketIcon}
      title={view === "upcoming" ? "No upcoming tickets" : "No past events yet"}
      action={
        view === "upcoming" && (
          <Button asChild>
            <Link href="/events">Find events</Link>
          </Button>
        )
      }
    >
      {view === "upcoming" &&
        "Bought tickets without signing in? They appear here once you've confirmed this account's email and signed in, as long as you used the same email at checkout."}
    </EmptyState>
  );
}
