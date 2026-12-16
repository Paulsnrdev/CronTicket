import type { Metadata } from "next";
import { Suspense } from "react";

import { ActionButton } from "@/components/shared/action-button";
import { NoteForm } from "@/components/shared/note-form";
import { PageSkeleton } from "@/components/shared/skeletons";
import { StatusPill } from "@/components/shared/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getDb } from "@/db";
import { approveRefundRequestAction, declineRefundRequestAction, markRefundFailedAction, refundOrderAction } from "@/features/admin/actions";
import { findOrderForRefund, listPendingRequests, listRecentRefunds } from "@/features/refunds/queries";
import { orderReferenceSchema } from "@/features/refunds/schemas";
import { refundableMinor } from "@/features/refunds/service";
import { formatDate, formatTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Refunds" };

const TZ = "Africa/Lagos";
const when = (date: Date) => `${formatDate(date, TZ)}, ${formatTime(date, TZ)}`;

export default function AdminRefundsPage(props: PageProps<"/ocean/refunds">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Refunds searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Refunds({ searchParams }: Pick<PageProps<"/ocean/refunds">, "searchParams">) {
  await requireArea("admin");
  const raw = (await searchParams).order;
  const reference = orderReferenceSchema.safeParse(Array.isArray(raw) ? raw[0] : raw);
  const db = getDb();
  const [lookup, requests, refunds] = await Promise.all([
    reference.success ? findOrderForRefund(db, reference.data) : null,
    listPendingRequests(db),
    listRecentRefunds(db),
  ]);

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-3xl font-bold">Refunds</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          A refund returns the ticket price; fees are kept. The tickets stop working at once, and the organizer&apos;s share
          leaves their balance when Paystack confirms.
        </p>
      </div>

      <section aria-labelledby="refund-order" className="flex flex-col gap-4">
        <h2 id="refund-order" className="text-lg font-semibold">
          Refund an order
        </h2>
        <form method="get" className="flex flex-wrap items-end gap-3 rounded-2xl bg-card p-4 ring-1 ring-foreground/10 sm:p-5" role="search">
          <label className="flex flex-col gap-1 text-sm font-medium">
            Order reference
            <Input name="order" defaultValue={reference.success ? reference.data : ""} placeholder="CT-7K4M9XQ2" className="w-48 font-mono uppercase" />
          </label>
          <Button type="submit" variant="outline">
            Find order
          </Button>
        </form>
        {raw !== undefined && !lookup && <p className="text-sm text-destructive">Order not found.</p>}
        {lookup && <OrderToRefund order={lookup} />}
      </section>

      <section aria-labelledby="requests" className="flex flex-col gap-4">
        <h2 id="requests" className="text-lg font-semibold">
          Buyer requests
        </h2>
        {requests.length === 0 ? (
          <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">No requests waiting.</p>
        ) : (
          <ul className="flex flex-col divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
            {requests.map((request) => (
              <li key={request.id} className="flex flex-col gap-3 p-4">
                <div className="flex flex-col gap-0.5">
                  <span className="font-semibold">
                    {formatMoney(refundableMinor(request.order), request.order.currency)} · {request.event.title}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    <span className="font-mono">{request.order.reference}</span> · {request.order.buyerName} · asked {when(request.createdAt)}
                  </span>
                  <span className="text-sm text-muted-foreground">Event starts {when(request.event.startsAt)}</span>
                </div>
                <blockquote className="rounded-xl bg-muted px-4 py-3 text-sm">{request.reason}</blockquote>
                <ActionButton
                  action={approveRefundRequestAction.bind(null, request.id)}
                  label="Approve and refund"
                  pendingLabel="Refunding…"
                  size="sm"
                  confirm={`Refund ${formatMoney(refundableMinor(request.order), request.order.currency)} to ${request.order.buyerName}? Their tickets stop working now.`}
                  success="Refund started. The buyer has been emailed."
                />
                <details className="text-sm">
                  <summary className="cursor-pointer text-muted-foreground">Decline…</summary>
                  <div className="mt-3">
                    <NoteForm
                      action={declineRefundRequestAction.bind(null, request.id)}
                      label="Note to the buyer"
                      description="Emailed to them. Their tickets stay valid."
                      minLength={10}
                      minMessage="Tell the buyer why, in a sentence or two."
                      submitLabel="Decline request"
                      pendingLabel="Declining…"
                      success="Declined. The buyer has been emailed."
                      variant="destructive"
                    />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="recent" className="flex flex-col gap-4">
        <h2 id="recent" className="text-lg font-semibold">
          Recent refunds
        </h2>
        {refunds.length === 0 ? (
          <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">No refunds yet.</p>
        ) : (
          <ul className="flex flex-col divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
            {refunds.map((refund) => (
              <li key={refund.id} className="flex flex-col gap-2 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="font-semibold">
                      {formatMoney(refund.amountMinor, refund.order.currency)} · {refund.eventTitle}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      <span className="font-mono">{refund.order.reference}</span> · {when(refund.createdAt)} ·{" "}
                      {refund.reversesSale ? `by ${refund.adminName ?? "a former admin"}` : "automatic, no tickets were issued"}
                    </span>
                    <span className="text-sm text-muted-foreground">{refund.reason}</span>
                  </div>
                  <StatusPill tone={refund.status === "processed" ? "success" : refund.status === "failed" ? "destructive" : "primary"}>
                    {refund.status === "processed" ? "Refunded" : refund.status === "failed" ? "Failed" : refund.confirmed ? "With Paystack" : "Not confirmed by Paystack"}
                  </StatusPill>
                </div>
                {refund.status === "pending" && !refund.confirmed && (
                  <ActionButton
                    action={markRefundFailedAction.bind(null, refund.id)}
                    label="Mark as failed"
                    pendingLabel="Saving…"
                    size="sm"
                    variant="outline"
                    confirm="Only do this if the Paystack dashboard shows no refund for this payment. The order can then be refunded again."
                    success="Marked as failed."
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function OrderToRefund({ order }: { order: NonNullable<Awaited<ReturnType<typeof findOrderForRefund>>> }) {
  const amount = formatMoney(refundableMinor(order), order.currency);
  const refundable = order.status === "paid" && !order.isComplimentary;

  return (
    <div className="flex flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-foreground/10">
      <div className="flex flex-col gap-0.5 text-sm">
        <span className="text-base font-semibold">{order.event.title}</span>
        <span>
          <span className="font-mono">{order.reference}</span> · {order.buyerName} ({order.buyerEmail})
        </span>
        <span className="text-muted-foreground">
          Paid {formatMoney(order.totalMinor, order.currency)}
          {order.paidAt && ` on ${when(order.paidAt)}`} · {order.validTickets} valid tickets
          {order.checkedInTickets > 0 && ` · ${order.checkedInTickets} already checked in`}
        </span>
      </div>
      {refundable ? (
        <NoteForm
          action={refundOrderAction.bind(null, order.id)}
          label="Reason"
          description={`Refunds ${amount}, the ticket price. Kept with the refund and in the audit log.`}
          minLength={3}
          minMessage="Say why, for the audit log."
          submitLabel={`Refund ${amount}`}
          pendingLabel="Refunding…"
          confirm={`Refund ${amount} to ${order.buyerName}? The tickets stop working now.`}
          success="Refund started."
          variant="destructive"
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          {order.isComplimentary ? "Complimentary tickets: nothing was paid." : `This order can't be refunded: it's ${order.status.replace("_", " ")}.`}
        </p>
      )}
    </div>
  );
}
