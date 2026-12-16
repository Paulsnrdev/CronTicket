import { ChevronLeftIcon, ChevronRightIcon, DownloadIcon, QrCodeIcon, VideoIcon } from "lucide-react";
import Link from "next/link";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { TicketPass } from "@/features/tickets/components/ticket-pass";
import { env } from "@/lib/env";
import { signTicketToken } from "@/lib/ticket-token";

import type { OrderWithTickets } from "../queries";

type OrderTicket = OrderWithTickets["tickets"][number];

// Only a valid ticket shows its QR and code. One given away keeps both private: they're the new owner's.
const usable = (ticket: OrderTicket) => ticket.status === "valid" && !ticket.transferred;

function ticketStatus(ticket: OrderTicket) {
  if (ticket.transferred) return "Transferred";
  if (ticket.status === "refunded") return "Refunded";
  if (ticket.status === "cancelled") return "Cancelled";
  return ticket.checkedInAt ? "Checked in" : null;
}

// One ticket's pass at a time, so a big order isn't a wall of QR codes at the gate. `?ticket=`
// picks it (counting from 1); without one, the first usable ticket. `pageUrl` is this page's own
// address with its key, so every link keeps the key.
export function OrderTickets({
  order,
  pageUrl,
  requested,
  pdfUrl,
}: {
  order: OrderWithTickets;
  pageUrl: string;
  requested: number;
  pdfUrl: string;
}) {
  const { event, tickets } = order;
  const fallback = Math.max(0, tickets.findIndex(usable));
  const index = Number.isInteger(requested) && requested >= 1 && requested <= tickets.length ? requested - 1 : fallback;
  const ticket = tickets[index];
  if (!ticket) return null;
  const href = (i: number) => `${pageUrl}&ticket=${i + 1}#pass`;
  const anyUsable = tickets.some(usable);

  return (
    <section aria-labelledby="tickets-heading" className="grid gap-8 md:grid-cols-[minmax(0,22rem)_1fr]">
      <div className="flex flex-col gap-3">
        <TicketPass
          id="pass"
          ticket={{ ...ticket, holderName: ticket.transferred ? "Given to someone else" : ticket.holderName }}
          event={event}
          token={usable(ticket) ? signTicketToken(ticket.id, ticket.tokenVersion, env().TICKET_SIGNING_SECRET) : null}
          status={ticketStatus(ticket)}
          hideCode={!usable(ticket)}
        />
        {tickets.length > 1 && (
          <nav aria-label="Tickets in this order" className="flex items-center justify-between gap-2">
            {index > 0 ? (
              <Button asChild variant="outline" size="icon-lg">
                <Link href={href(index - 1)} aria-label="Previous ticket">
                  <ChevronLeftIcon aria-hidden />
                </Link>
              </Button>
            ) : (
              <span className="size-10" />
            )}
            <span className="text-sm font-medium">
              Ticket {index + 1} of {tickets.length}
            </span>
            {index < tickets.length - 1 ? (
              <Button asChild variant="outline" size="icon-lg">
                <Link href={href(index + 1)} aria-label="Next ticket">
                  <ChevronRightIcon aria-hidden />
                </Link>
              </Button>
            ) : (
              <span className="size-10" />
            )}
          </nav>
        )}
      </div>

      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="tickets-heading" className="text-xl font-bold">
            {tickets.length === 1 ? "Your ticket" : `Your ${tickets.length} tickets`}
          </h2>
          {anyUsable && (
            <Button asChild variant="outline">
              {/* A plain link: the browser downloads the file, no client JavaScript needed. */}
              <a href={pdfUrl} download>
                <DownloadIcon aria-hidden />
                {tickets.length === 1 ? "Download PDF" : "Download all (PDF)"}
              </a>
            </Button>
          )}
        </div>

        {tickets.length > 1 && (
          <ul className="flex flex-col divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
            {tickets.map((item, i) => {
              const status = ticketStatus(item);
              return (
                <li key={item.id}>
                  <Link
                    href={href(i)}
                    aria-current={i === index ? "true" : undefined}
                    className={cn("flex items-center gap-3 px-4 py-3 hover:bg-muted/50", i === index && "bg-muted")}
                  >
                    <span
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold",
                        i === index ? "bg-foreground text-background" : "bg-muted",
                      )}
                    >
                      {i + 1}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-medium">{item.tierName}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {item.transferred ? "Given to someone else" : item.holderName}
                      </span>
                    </span>
                    {status ? (
                      <span className="rounded-full bg-background px-2.5 py-0.5 text-xs font-semibold">{status}</span>
                    ) : (
                      i !== index && <span className="text-sm font-medium text-primary">Show</span>
                    )}
                    <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        <p className="flex gap-2 rounded-2xl bg-card p-5 text-sm ring-1 ring-foreground/10">
          <QrCodeIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          Show the QR code at the entrance, with your screen brightness up. Each one admits one person, once.
        </p>

        {event.format === "online" && event.onlineUrl && (
          <Button asChild className="self-start">
            <a href={event.onlineUrl} target="_blank" rel="noopener noreferrer">
              <VideoIcon aria-hidden />
              Join the event online
            </a>
          </Button>
        )}
      </div>
    </section>
  );
}
