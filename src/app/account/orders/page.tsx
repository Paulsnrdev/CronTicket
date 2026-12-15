import { ReceiptIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { orderPath } from "@/features/orders/access";
import { OrderAmounts } from "@/features/orders/components/order-amounts";
import { OrderStatusBadge } from "@/features/orders/components/order-status-badge";
import { listMyOrders } from "@/features/orders/queries";
import { formatDate } from "@/lib/dates";
import { env } from "@/lib/env";
import { formatMoney } from "@/lib/money";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Orders and payments" };

// Payment records are kept in Lagos time, like the events.
const TIME_ZONE = "Africa/Lagos";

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
    <div className="flex flex-col gap-8">
      <PageHeader title="Orders and payments" description="Every order you've placed, what you paid and how." />

      {orders.length === 0 ? (
        <EmptyState
          icon={ReceiptIcon}
          title="No orders yet"
          action={
            <Button asChild>
              <Link href="/events">Find events</Link>
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-5 xl:grid-cols-2">
          {orders.map((order) => (
            <li key={order.id} className="panel flex flex-col gap-5 p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <Link href={`/events/${order.event.slug}`} className="font-semibold hover:underline">
                    {order.event.title}
                  </Link>
                  <p className="text-sm text-muted-foreground">
                    <span className="font-mono">{order.reference}</span> · ordered {formatDate(order.createdAt, TIME_ZONE)}
                  </p>
                </div>
                <OrderStatusBadge status={order.status} />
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
