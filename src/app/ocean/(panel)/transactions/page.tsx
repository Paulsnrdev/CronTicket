import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ActionButton } from "@/components/shared/action-button";
import { PageSkeleton } from "@/components/shared/skeletons";
import { StatusPill } from "@/components/shared/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getDb } from "@/db";
import { recheckPaymentAction } from "@/features/admin/actions";
import { readTransactionFilters, TRANSACTION_VIEWS } from "@/features/admin/schemas";
import { listTransactions } from "@/features/admin/transactions";
import { formatDate, formatTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Transactions" };

const TZ = "Africa/Lagos";

const PAYMENT_STATUS = {
  success: { label: "Paid", tone: "success" },
  pending: { label: "Not completed", tone: "muted" },
  failed: { label: "Failed", tone: "destructive" },
  abandoned: { label: "Abandoned", tone: "muted" },
} as const;

export default function AdminTransactionsPage(props: PageProps<"/ocean/transactions">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Transactions searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Transactions({ searchParams }: Pick<PageProps<"/ocean/transactions">, "searchParams">) {
  await requireArea("admin");
  const filters = readTransactionFilters(await searchParams);
  const { transactions, more } = await listTransactions(getDb(), filters);
  const when = (date: Date) => `${formatDate(date, TZ)}, ${formatTime(date, TZ)}`;
  const link = (changes: Partial<typeof filters>) => {
    const next = { ...filters, page: 1, ...changes };
    const params = new URLSearchParams();
    if (next.q) params.set("q", next.q);
    if (next.view !== "all") params.set("view", next.view);
    if (next.page > 1) params.set("page", String(next.page));
    const query = params.toString();
    return query ? `/ocean/transactions?${query}` : "/ocean/transactions";
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-bold">Transactions</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Every Paystack payment attempt. An order can have several: a buyer who retries gets a new one each time.
        </p>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3 rounded-2xl bg-card p-4 ring-1 ring-foreground/10 sm:p-5" role="search">
        {filters.view !== "all" && <input type="hidden" name="view" value={filters.view} />}
        <label className="flex min-w-56 flex-1 flex-col gap-1 text-sm font-medium">
          Order reference, payment reference or buyer email
          <Input name="q" defaultValue={filters.q} type="search" />
        </label>
        <Button type="submit">Search</Button>
      </form>

      <nav aria-label="Transaction views" className="flex flex-wrap gap-2">
        {Object.entries(TRANSACTION_VIEWS).map(([key, label]) => (
          <Link
            key={key}
            href={link({ view: key as typeof filters.view })}
            aria-current={key === filters.view ? "page" : undefined}
            className={cn("rounded-full px-3.5 py-1.5 text-sm font-medium ring-1", key === filters.view ? "bg-foreground text-background ring-foreground" : "bg-card ring-foreground/10 hover:bg-muted")}
          >
            {label}
          </Link>
        ))}
      </nav>

      {transactions.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">No transactions match.</p>
      ) : (
        <ul className="flex flex-col divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
          {transactions.map((payment) => (
            <li key={payment.id} className="flex flex-col gap-2 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-semibold">
                    {formatMoney(payment.amountMinor, payment.currency)} · {payment.eventTitle}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {payment.order.buyerName} · {payment.order.buyerEmail}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Order <span className="font-mono">{payment.order.reference}</span> · payment{" "}
                    <span className="font-mono">{payment.reference}</span> · {when(payment.createdAt)}
                    {payment.channel && ` · ${payment.channel}`}
                    {payment.feeMinor !== null && ` · Paystack fee ${formatMoney(payment.feeMinor, payment.currency)}`}
                  </span>
                </div>
                <div className="flex flex-col items-end gap-1 text-sm">
                  <StatusPill tone={PAYMENT_STATUS[payment.status].tone}>{PAYMENT_STATUS[payment.status].label}</StatusPill>
                  {payment.order.status === "needs_review" && <StatusPill tone="destructive">Needs review</StatusPill>}
                  {payment.order.status === "refunded" && <StatusPill>Order refunded</StatusPill>}
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                {(payment.status === "pending" || payment.status === "abandoned") && (
                  <ActionButton
                    action={recheckPaymentAction.bind(null, payment.id)}
                    label="Check with Paystack"
                    pendingLabel="Checking…"
                    size="sm"
                    variant="outline"
                    success="Checked with Paystack."
                  />
                )}
                {payment.status === "success" && payment.order.status === "paid" && (
                  <Button asChild variant="ghost" size="sm">
                    <Link href={`/ocean/refunds?order=${payment.order.reference}`}>Refund…</Link>
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {(filters.page > 1 || more) && (
        <nav aria-label="Pages" className="flex justify-between">
          {filters.page > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={link({ page: filters.page - 1 })}>Previous</Link>
            </Button>
          ) : (
            <span />
          )}
          {more && (
            <Button asChild variant="outline" size="sm">
              <Link href={link({ page: filters.page + 1 })}>Next</Link>
            </Button>
          )}
        </nav>
      )}
    </div>
  );
}
