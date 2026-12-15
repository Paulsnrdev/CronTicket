import { formatMoney } from "@/lib/money";

type Amounts = {
  currency: string;
  subtotalMinor: number;
  discountMinor: number;
  buyerFeeMinor: number;
  commissionMinor: number;
  feeBearer: "buyer" | "organizer";
  totalMinor: number;
};

// What the buyer paid, line by line. The order stores the buyer's fees as one amount; the service
// fee is the commission when the buyer paid it, and the rest is payment processing.
export function OrderAmounts({ order }: { order: Amounts }) {
  const money = (minor: number) => formatMoney(minor, order.currency);
  const serviceFee = order.feeBearer === "buyer" ? order.commissionMinor : 0;
  const processing = order.buyerFeeMinor - serviceFee;

  return (
    <dl className="flex flex-col gap-2.5 text-sm tabular-nums [&_dt]:text-muted-foreground">
      <Row label="Tickets" value={money(order.subtotalMinor)} />
      {order.discountMinor > 0 && <Row label="Discount" value={`−${money(order.discountMinor)}`} />}
      {serviceFee > 0 && <Row label="Service fee" value={money(serviceFee)} />}
      {processing > 0 && <Row label="Payment processing" value={money(processing)} />}
      <div className="mt-1 flex items-baseline justify-between border-t pt-3">
        <dt className="font-semibold text-foreground!">Total paid</dt>
        <dd className="text-lg font-semibold">{order.totalMinor === 0 ? "Free" : money(order.totalMinor)}</dd>
      </div>
    </dl>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
