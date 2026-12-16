import { DownloadIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { TicketQr } from "@/features/orders/components/ticket-qr";
import { formatEventRange } from "@/lib/dates";

import type { MyTicket } from "../queries";
import { ticketStatusLabel } from "../status";

// The ticket as it's shown at the door: QR code above a tear line, the details below. `token` is
// the signed QR payload, null when the ticket can't be used.
export function TicketPass({ ticket, token }: { ticket: MyTicket; token: string | null }) {
  const status = ticketStatusLabel(ticket);
  const { event } = ticket;

  return (
    <section aria-label="Ticket" className="overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
      <div className="flex flex-col items-center gap-4 p-6">
        <div className="text-center">
          <p className="font-bold text-balance">{event.title}</p>
          <p className="text-sm text-muted-foreground">{formatEventRange(event.startsAt, event.endsAt, event.timezone)}</p>
        </div>
        {token ? (
          <div className="w-full max-w-60 rounded-xl bg-white p-2 ring-1 ring-foreground/10">
            <TicketQr token={token} label={`QR code for your ${ticket.tierName} ticket`} />
          </div>
        ) : (
          <p className="flex aspect-square w-full max-w-60 items-center justify-center rounded-xl bg-muted text-lg font-semibold">
            {status}
          </p>
        )}
        {token && status && <p className="rounded-full bg-muted px-3 py-1 text-sm font-semibold">{status}</p>}
      </div>

      {/* The tear line, with a notch cut into each edge. */}
      <div className="relative border-t-2 border-dashed" aria-hidden>
        <span className="absolute -top-3 -left-3 size-6 rounded-full bg-background ring-1 ring-foreground/10" />
        <span className="absolute -top-3 -right-3 size-6 rounded-full bg-background ring-1 ring-foreground/10" />
      </div>

      <div className="flex flex-col gap-4 p-6">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div className="col-span-2">
            <dt className="text-xs text-muted-foreground">Ticket code</dt>
            <dd className="font-mono text-2xl font-bold tracking-widest">{ticket.code}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Ticket</dt>
            <dd className="font-semibold">{ticket.tierName}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Name</dt>
            <dd className="font-semibold break-words">{ticket.holderName}</dd>
          </div>
        </dl>
        {token && (
          <Button asChild variant="outline" className="w-full">
            <a href={`/api/v1/tickets/${ticket.id}/pdf`} download>
              <DownloadIcon aria-hidden />
              Download PDF
            </a>
          </Button>
        )}
      </div>
    </section>
  );
}
