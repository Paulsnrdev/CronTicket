import { ArrowDownLeftIcon, ArrowUpRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { getDb } from "@/db";
import { NoTickets, TicketGroups, type TicketGroup } from "@/features/tickets/components/ticket-list";
import { listMyTickets } from "@/features/tickets/queries";
import { listTransferHistory, type TransferHistoryItem } from "@/features/transfers/queries";
import { formatDate } from "@/lib/dates";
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
        <Groups groups={await listMyTickets(db, user.id, view, now)} view={view} />
      )}
    </div>
  );
}

function Groups({ groups, view }: { groups: TicketGroup[]; view: "upcoming" | "past" }) {
  return groups.length === 0 ? <NoTickets view={view} /> : <TicketGroups groups={groups} />;
}

const TRANSFER_STATUS = { pending: "Waiting to be accepted", accepted: "Accepted", cancelled: "Cancelled", expired: "Expired" };

function TransferHistory({ items }: { items: TransferHistoryItem[] }) {
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl bg-card px-6 py-12 text-center ring-1 ring-foreground/10">
        <p className="font-semibold">No transfers yet</p>
        <p className="max-w-md text-sm text-muted-foreground">To give a ticket to someone, open it and use &ldquo;Give this ticket to someone&rdquo;.</p>
      </div>
    );
  }
  return (
    <ul className="divide-y rounded-2xl bg-card ring-1 ring-foreground/10">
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
