import { CircleAlertIcon, DownloadIcon, HourglassIcon, IdCardIcon, VideoIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import { NoteForm } from "@/components/shared/note-form";
import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { REFUND_POLICIES } from "@/features/checkout/refund-policy";
import { OrderAmounts } from "@/features/orders/components/order-amounts";
import { TicketQr } from "@/features/orders/components/ticket-qr";
import { getGuestOrder, type OrderWithTickets } from "@/features/orders/queries";
import { orderLinkSchema } from "@/features/orders/schemas";
import { requestRefundAction } from "@/features/refunds/actions";
import { latestRequest } from "@/features/refunds/queries";
import { refundableMinor, requestBlocker } from "@/features/refunds/service";
import { formatEventRange } from "@/lib/dates";
import { env } from "@/lib/env";
import { formatMoney } from "@/lib/money";
import { signTicketToken } from "@/lib/ticket-token";

// The key in the URL works like a password: keep the page out of search engines, and send no
// Referer, so following a link from here can't hand the key to another site.
export const metadata: Metadata = { title: "Your tickets", robots: { index: false }, referrer: "no-referrer" };

// A buyer's tickets, opened from the link in their confirmation email. No account needed.
export default function OrderPage(props: PageProps<"/orders/[reference]">) {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <Suspense fallback={<PageSkeleton />}>
        <Order params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Order({ params, searchParams }: PageProps<"/orders/[reference]">) {
  const link = orderLinkSchema.safeParse({ reference: (await params).reference, key: (await searchParams).key });
  if (!link.success) notFound();
  const order = await getGuestOrder(getDb(), link.data.reference, link.data.key);
  if (!order) notFound();

  const { event } = order;
  const where = event.format === "online" ? "Online event" : [event.venueName, event.address, event.city].filter(Boolean).join(", ");
  const pdfUrl = `/api/v1/orders/${order.reference}/tickets.pdf?key=${encodeURIComponent(link.data.key)}`;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">
          Order <span className="font-mono font-semibold text-foreground">{order.reference}</span>
        </p>
        <h1 className="text-3xl font-bold">{event.title}</h1>
        <p className="text-muted-foreground">
          {formatEventRange(event.startsAt, event.endsAt, event.timezone)} · {where}
        </p>
        <p>
          <Link href={`/events/${event.slug}`} className="text-sm font-medium text-primary hover:underline">
            Event details
          </Link>
        </p>
      </header>

      {order.status === "paid" ? <Tickets order={order} pdfUrl={pdfUrl} /> : <NotIssued status={order.status} />}

      {order.status === "paid" && order.refundPolicy === "until_7_days" && <RefundRequest order={order} linkKey={link.data.key} />}

      <div className="grid gap-6 md:grid-cols-2">
        <Summary order={order} />
        <section aria-labelledby="good-to-know" className="flex flex-col gap-3 rounded-xl bg-card p-5 text-sm ring-1 ring-foreground/10">
          <h2 id="good-to-know" className="text-lg font-bold">
            Good to know
          </h2>
          {event.minAge && (
            <p className="flex gap-2">
              <IdCardIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
              {event.minAge}+ only. You may be asked for ID at the door.
            </p>
          )}
          <p>
            <span className="font-semibold">{REFUND_POLICIES[order.refundPolicy].title}.</span>{" "}
            <span className="text-muted-foreground">{REFUND_POLICIES[order.refundPolicy].detail}</span>{" "}
            <Link href="/refund-policy" className="font-medium text-primary hover:underline">
              Refund policy
            </Link>
          </p>
          <p className="text-muted-foreground">
            This page opens without an account, so anyone with its link can see these tickets. Only share it with people
            you&apos;re buying for.
          </p>
        </section>
      </div>
    </div>
  );
}

function Tickets({ order, pdfUrl }: { order: OrderWithTickets; pdfUrl: string }) {
  const secret = env().TICKET_SIGNING_SECRET;
  const { event } = order;

  return (
    <section aria-labelledby="tickets-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="tickets-heading" className="text-xl font-bold">
          {order.tickets.length === 1 ? "Your ticket" : `Your ${order.tickets.length} tickets`}
        </h2>
        {order.tickets.some((ticket) => ticket.status === "valid" && !ticket.transferred) && (
          <Button asChild variant="outline">
            {/* A plain link: the browser downloads the file, no client JavaScript needed. */}
            <a href={pdfUrl} download>
              <DownloadIcon aria-hidden />
              Download PDF
            </a>
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        Show the QR code at the entrance, with your screen brightness up. Each one admits one person, once.
      </p>
      {event.format === "online" && event.onlineUrl && (
        <p className="flex items-center gap-2 text-sm">
          <VideoIcon className="size-4" aria-hidden />
          <a href={event.onlineUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline">
            Join the event online
          </a>
        </p>
      )}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {order.tickets.map((ticket, index) => {
          // A ticket given away shows neither its QR nor its code: they're the new owner's.
          const usable = ticket.status === "valid" && !ticket.transferred;
          return (
            <li key={ticket.id} className="flex flex-col items-center gap-3 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
              {usable ? (
                <div className="w-full max-w-56">
                  <TicketQr
                    token={signTicketToken(ticket.id, ticket.tokenVersion, secret)}
                    label={`QR code for ticket ${index + 1}, ${ticket.tierName}`}
                  />
                </div>
              ) : (
                <p className="flex aspect-square w-full max-w-56 items-center justify-center rounded-md bg-muted text-sm font-semibold">
                  {ticket.transferred ? "Transferred" : ticket.status === "refunded" ? "Refunded" : "Cancelled"}
                </p>
              )}
              {usable && <p className="font-mono text-xl font-bold tracking-widest">{ticket.code}</p>}
              <div className="text-center text-sm">
                <p className="font-semibold">{ticket.tierName}</p>
                <p className="text-muted-foreground">
                  {ticket.transferred ? "Given to someone else" : ticket.holderName} · Ticket {index + 1} of {order.tickets.length}
                </p>
                {ticket.checkedInAt && <p className="text-muted-foreground">Checked in</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// An order link exists from checkout on, so it can be opened before payment settles or after a refund.
function NotIssued({ status }: { status: OrderWithTickets["status"] }) {
  const messages: Partial<Record<OrderWithTickets["status"], { icon: ReactNode; title: string; body: string }>> = {
    pending: {
      icon: <HourglassIcon className="size-6 text-primary" aria-hidden />,
      title: "Payment not confirmed yet",
      body: "Your tickets appear here as soon as the payment is confirmed. Refresh in a minute.",
    },
    refunded: {
      icon: <CircleAlertIcon className="size-6 text-destructive" aria-hidden />,
      title: "This order was refunded",
      body: "Its tickets are no longer valid.",
    },
  };
  const message = messages[status] ?? {
    icon: <CircleAlertIcon className="size-6 text-destructive" aria-hidden />,
    title: "No tickets on this order",
    body: "This order wasn't completed, so no tickets were issued. If you were charged, contact us with the order reference.",
  };

  return (
    <section className="flex items-start gap-3 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
      {message.icon}
      <div>
        <h2 className="font-bold">{message.title}</h2>
        <p className="text-sm text-muted-foreground">{message.body}</p>
      </div>
    </section>
  );
}

// Under the 7-day policy a buyer can ask for the ticket price back; an admin decides.
async function RefundRequest({ order, linkKey }: { order: OrderWithTickets; linkKey: string }) {
  const request = await latestRequest(getDb(), order.id);
  const refunding = order.tickets.length > 0 && order.tickets.every((ticket) => ticket.status === "refunded");
  if (refunding) return null;
  const blocker = requestBlocker({ ...order, startsAt: order.event.startsAt }, new Date());
  const amount = formatMoney(refundableMinor(order), order.currency);

  return (
    <section aria-labelledby="refund-heading" className="flex flex-col gap-3 rounded-xl bg-card p-5 text-sm ring-1 ring-foreground/10">
      <h2 id="refund-heading" className="text-lg font-bold">
        Can&apos;t make it?
      </h2>
      {request?.status === "pending" ? (
        <p>We&apos;ve got your refund request. We&apos;ll email you when it&apos;s decided; until then your tickets stay valid.</p>
      ) : (
        <>
          {request?.status === "declined" && (
            <p>
              Your last request wasn&apos;t approved
              {request.decisionNote ? `: ${request.decisionNote}` : "."}
            </p>
          )}
          {blocker ? (
            <p className="text-muted-foreground">{blocker}</p>
          ) : (
            <>
              <p className="text-muted-foreground">
                You can ask for a refund of {amount}, the ticket price, up to 7 days before the event. Fees aren&apos;t refundable.
                If it&apos;s approved, these tickets stop working.
              </p>
              <NoteForm
                action={requestRefundAction.bind(null, order.reference, linkKey)}
                label="Why do you need a refund?"
                minLength={10}
                minMessage="Tell us why, in a sentence or two."
                submitLabel="Ask for a refund"
                pendingLabel="Sending…"
                success="Request sent. We'll email you."
                variant="outline"
              />
            </>
          )}
        </>
      )}
    </section>
  );
}

function Summary({ order }: { order: OrderWithTickets }) {
  return (
    <section aria-labelledby="summary-heading" className="flex flex-col gap-3 rounded-xl bg-card p-5 text-sm ring-1 ring-foreground/10">
      <h2 id="summary-heading" className="text-lg font-bold">
        Payment
      </h2>
      <OrderAmounts order={order} />
      <p className="text-muted-foreground">Booked by {order.buyerName}</p>
    </section>
  );
}
