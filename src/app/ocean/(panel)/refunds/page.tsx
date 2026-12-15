import type { Metadata } from "next";
import { Suspense } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { ActionButton } from "@/components/shared/action-button";
import { NoteForm } from "@/components/shared/note-form";
import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getDb } from "@/db";
import { approveRefundRequestAction, declineRefundRequestAction, markRefundFailedAction, refundOrderAction } from "@/features/admin/actions";
import { findOrderForRefund, listPendingRequests, listRecentRefunds } from "@/features/refunds/queries";
import { orderReferenceSchema } from "@/features/refunds/schemas";
import { refundableMinor } from "@/features/refunds/service";
import { formatDate, formatTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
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
        <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Refunds</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          A refund returns the ticket price; fees are kept. The tickets stop working at once, and the organizer&apos;s share
          leaves their balance when Paystack confirms.
        </p>
      </div>

      <section aria-labelledby="refund-order" className="flex flex-col gap-4">
        <h2 id="refund-order" className="text-xl font-bold">
          Refund an order
        </h2>
        <form method="get" className="flex flex-wrap items-end gap-3" role="search">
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
        <h2 id="requests" className="text-xl font-bold">
          Buyer requests
        </h2>
        {requests.length === 0 ? (
          <EmptyState title="No requests waiting." className="py-10" />
        ) : (
          <ul className="flex flex-col divide-y rounded-xl border bg-card overflow-hidden">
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
                <blockquote className="border-l-2 pl-3 text-sm">{request.reason}</blockquote>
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
        <h2 id="recent" className="text-xl font-bold">
          Recent refunds
        </h2>
        {refunds.length === 0 ? (
          <EmptyState title="No refunds yet." className="py-10" />
        ) : (
          <ul className="flex flex-col divide-y rounded-xl border bg-card overflow-hidden">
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
                  <span className={cn("text-sm font-medium", refund.status === "failed" && "text-destructive")}>
                    {refund.status === "processed" ? "Refunded" : refund.status === "failed" ? "Failed" : refund.confirmed ? "With Paystack" : "Not confirmed by Paystack"}
                  </span>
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
    <div className="flex flex-col gap-4 rounded-xl border p-4 bg-card">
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
