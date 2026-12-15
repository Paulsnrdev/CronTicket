import { ArrowDownLeftIcon, ArrowUpRightIcon, ChevronRightIcon, TicketIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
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
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold">My tickets</h1>
        <nav aria-label="Which tickets" className="flex gap-1 rounded-lg bg-muted p-1 text-sm font-medium">
          {(["upcoming", "past", "transfers"] as const).map((option) => (
            <Link
              key={option}
              href={option === "upcoming" ? "/account/tickets" : `/account/tickets?view=${option}`}
              aria-current={view === option ? "page" : undefined}
              className={cn(
                "rounded-md px-3 py-1.5 capitalize",
                view === option ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {option}
            </Link>
          ))}
        </nav>
      </div>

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
    <ul className="flex flex-col gap-4">
      {groups.map(({ event, tickets }) => (
        <li key={event.id} className="rounded-xl bg-card ring-1 ring-foreground/10">
          <div className="flex flex-col gap-1 border-b p-5">
            <Link href={`/events/${event.slug}`} className="text-lg font-bold hover:underline">
              {event.title}
            </Link>
            <p className="text-sm text-muted-foreground">
              {formatEventRange(event.startsAt, event.endsAt, event.timezone)} ·{" "}
              {event.format === "online" ? "Online" : [event.venueName, event.city].filter(Boolean).join(", ")}
            </p>
          </div>
          <ul className="divide-y">
            {tickets.map((ticket) => {
              const status = ticketStatusLabel(ticket);
              return (
                <li key={ticket.id}>
                  <Link href={`/account/tickets/${ticket.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/50">
                    <TicketIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="flex-1 text-sm">
                      <span className="font-medium">{ticket.tierName}</span>{" "}
                      <span className="font-mono text-muted-foreground">{ticket.code}</span>
                    </span>
                    {status && <span className="text-xs font-medium text-muted-foreground">{status}</span>}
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
      <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-10 text-center">
        <p className="font-semibold">No transfers yet</p>
        <p className="max-w-md text-sm text-muted-foreground">To give a ticket to someone, open it and use &ldquo;Give this ticket to someone&rdquo;.</p>
      </div>
    );
  }
  return (
    <ul className="divide-y rounded-xl bg-card ring-1 ring-foreground/10">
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
          <span className="text-xs font-medium whitespace-nowrap text-muted-foreground">{TRANSFER_STATUS[item.status]}</span>
        </li>
      ))}
    </ul>
  );
}

function Empty({ view }: { view: "upcoming" | "past" }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
      <TicketIcon className="size-8 text-muted-foreground" aria-hidden />
      <p className="font-semibold">{view === "upcoming" ? "No upcoming tickets" : "No past events yet"}</p>
      {view === "upcoming" && (
        <>
          <p className="max-w-md text-sm text-muted-foreground">
            Bought tickets without signing in? They appear here once you&apos;ve confirmed this account&apos;s email and
            signed in, as long as you used the same email at checkout.
          </p>
          <Button asChild>
            <Link href="/events">Find events</Link>
          </Button>
        </>
      )}
    </div>
  );
}
