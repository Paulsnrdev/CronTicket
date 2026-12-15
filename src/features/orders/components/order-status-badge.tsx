import { StatusBadge, type Tone } from "@/components/shared/status-badge";
import type { orderStatus } from "@/db/schema/orders";

type OrderStatus = (typeof orderStatus.enumValues)[number];

// How an order's status reads to its buyer.
const ORDER_STATUS: Record<OrderStatus, { label: string; tone: Tone }> = {
  pending: { label: "Awaiting payment", tone: "warning" },
  paid: { label: "Paid", tone: "success" },
  failed: { label: "Payment failed", tone: "destructive" },
  expired: { label: "Expired", tone: "neutral" },
  refunded: { label: "Refunded", tone: "neutral" },
  partially_refunded: { label: "Partly refunded", tone: "neutral" },
  needs_review: { label: "Being checked", tone: "warning" },
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { label, tone } = ORDER_STATUS[status];
  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}
