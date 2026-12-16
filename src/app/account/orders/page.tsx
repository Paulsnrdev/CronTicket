import { ReceiptIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { orderPath } from "@/features/orders/access";
import { OrderAmounts } from "@/features/orders/components/order-amounts";
import { listMyOrders } from "@/features/orders/queries";
import { formatDate } from "@/lib/dates";
import { env } from "@/lib/env";
import { formatMoney } from "@/lib/money";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Orders and payments" };

// Payment records are kept in Lagos time, like the events.
const TIME_ZONE = "Africa/Lagos";

const STATUS: Record<string, string> = {
  paid: "Paid",
  refunded: "Refunded",
  partially_refunded: "Partly refunded",
  needs_review: "Being checked",
};

const CHANNELS: Record<string, string> = { card: "card", bank: "bank", bank_transfer: "bank transfer", ussd: "USSD", qr: "QR", mobile_money: "mobile money" };

export default function OrdersPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Orders />
    </Suspense>
  );
}

async function Orders() {
  const user = await requireArea("account");
  const orders = await listMyOrders(getDb(), user.id);
  const secret = env().BETTER_AUTH_SECRET;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold">Orders and payments</h1>

      {orders.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-card px-6 py-12 text-center ring-1 ring-foreground/10">
          <ReceiptIcon className="size-8 text-muted-foreground" aria-hidden />
          <p className="font-semibold">No orders yet</p>
          <Button asChild>
            <Link href="/events">Find events</Link>
          </Button>
        </div>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {orders.map((order) => (
            <li key={order.id} className="flex flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-foreground/10">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <Link href={`/events/${order.event.slug}`} className="font-bold hover:underline">
                    {order.event.title}
                  </Link>
                  <p className="text-sm text-muted-foreground">
                    <span className="font-mono">{order.reference}</span> · ordered {formatDate(order.createdAt, TIME_ZONE)}
                  </p>
                </div>
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap">{STATUS[order.status]}</span>
              </div>

              <OrderAmounts order={order} />

              {(order.payments.length > 0 || order.refunds.length > 0) && (
                <ul className="flex flex-col gap-1 border-t pt-3 text-sm text-muted-foreground">
                  {order.payments.map((payment, index) => (
                    <li key={`p${index}`}>
                      Paid {formatMoney(payment.amountMinor, order.currency)}
                      {payment.channel && ` by ${CHANNELS[payment.channel] ?? payment.channel}`}
                      {payment.paidAt && ` on ${formatDate(payment.paidAt, TIME_ZONE)}`}
                    </li>
                  ))}
                  {order.refunds.map((refund, index) => (
                    <li key={`r${index}`}>
                      Refund of {formatMoney(refund.amountMinor, order.currency)}:{" "}
                      {refund.status === "processed" ? "sent to your payment method" : refund.status === "failed" ? "failed, our team will contact you" : "in progress"}
                    </li>
                  ))}
                </ul>
              )}

              {order.status === "paid" && (
                <Button asChild variant="outline" className="self-start">
                  <Link href={orderPath(order.reference, secret)}>View order and tickets</Link>
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
