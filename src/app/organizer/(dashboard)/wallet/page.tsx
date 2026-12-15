import { BanknoteIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { ActionButton } from "@/components/shared/action-button";
import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { requireOrganizer } from "@/features/organizers/queries";
import { cancelPayoutAction } from "@/features/wallet/actions";
import { NEW_ACCOUNT_WAIT_MS } from "@/features/wallet/accounts";
import { PayoutForm } from "@/features/wallet/components/payout-form";
import { LEDGER_PER_PAGE, ledgerHistory, listPayoutAccounts, listPayouts, walletBalances } from "@/features/wallet/queries";
import { MIN_PAYOUT_MINOR } from "@/features/wallet/schemas";
import { formatDate, formatTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Wallet" };

const TZ = "Africa/Lagos";
const PAYOUT_STATUS = {
  requested: "Waiting for approval",
  approved: "Approved",
  processing: "Sending",
  paid: "Paid",
  failed: "Failed, returned to your balance",
  rejected: "Not approved, returned to your balance",
  cancelled: "Cancelled",
} as const;

type Entry = Awaited<ReturnType<typeof ledgerHistory>>[number];

// Plain words for each ledger line. Every movement is a pair (out of one balance, into another),
// so both lines are shown and each says which balance it changed.
function describe(entry: Entry) {
  const order = entry.orderReference ? `order ${entry.orderReference}${entry.eventTitle ? ` · ${entry.eventTitle}` : ""}` : "";
  const payout = entry.payoutReference ?? "";
  switch (entry.type) {
    case "sale":
      return `Ticket sale · ${order}`;
    case "release":
      return entry.bucket === "available" ? `Ready to pay out · ${order}` : `Settled by Paystack · ${order}`;
    case "payout":
      return entry.bucket === "available" ? `Payout requested · ${payout}` : `Payout ${payout}`;
    case "payout_reversal":
      return `Payout returned · ${payout}`;
    case "refund":
      return `Refund · ${order}`;
    case "chargeback":
      return `Chargeback · ${order}`;
  }
}

const BUCKET = { pending: "Pending", available: "Available", paid_out: "Paid out" } as const;

export default function WalletPage(props: PageProps<"/organizer/wallet">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Wallet searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Wallet({ searchParams }: Pick<PageProps<"/organizer/wallet">, "searchParams">) {
  const { user, organizer } = await requireOrganizer();
  const rawPage = Number((await searchParams).page);
  const page = Number.isInteger(rawPage) && rawPage > 1 && rawPage < 10_000 ? rawPage : 1;
  const db = getDb();
  const [balances, accounts, payouts, entries] = await Promise.all([
    walletBalances(db, organizer.id),
    listPayoutAccounts(db, organizer.id),
    listPayouts(db, organizer.id),
    ledgerHistory(db, organizer.id, page),
  ]);
  const now = new Date().getTime();
  const more = entries.length > LEDGER_PER_PAGE;
  const shown = entries.slice(0, LEDGER_PER_PAGE);
  const when = (date: Date) => `${formatDate(date, TZ)}, ${formatTime(date, TZ)}`;

  // Why a payout can't be requested yet, if it can't.
  const blocker =
    organizer.verificationStatus !== "verified"
      ? organizer.verificationStatus === "pending"
        ? "Payouts open once CronTicket verifies your organizer profile. Your ID is being reviewed."
        : "Payouts open once CronTicket verifies your organizer profile."
      : !user.emailVerified
        ? "Confirm your email address to request payouts."
        : accounts.length === 0
          ? "Add the bank account you'd like to be paid into."
          : balances.availableMinor < MIN_PAYOUT_MINOR
            ? `You can request a payout once at least ${formatMoney(MIN_PAYOUT_MINOR)} is available.`
            : null;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Wallet</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Ticket sales become available the next business day after payment, once Paystack has settled them.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/organizer/wallet/accounts">
            <BanknoteIcon aria-hidden />
            Payout accounts
          </Link>
        </Button>
      </div>

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Balance label="Available" value={balances.availableMinor} note="Ready to pay out" strong />
        <Balance label="Pending" value={balances.pendingMinor} note="Waiting for settlement" />
        <Balance label="On its way" value={balances.onTheWayMinor} note="Requested payouts" />
        <Balance label="Paid out" value={balances.paidOutMinor} note="Sent to your bank" />
      </dl>

      <section aria-labelledby="request" className="flex flex-col gap-4 rounded-xl border p-4 sm:p-6 bg-card">
        <h2 id="request" className="text-xl font-semibold">
          Request a payout
        </h2>
        {blocker ? (
          <p className="text-sm text-muted-foreground">
            {blocker}{" "}
            {(organizer.verificationStatus === "unverified" || organizer.verificationStatus === "rejected") && (
              <Link href="/organizer/profile#verification" className="font-medium text-primary hover:underline">
                Get verified
              </Link>
            )}
          </p>
        ) : (
          <PayoutForm
            availableMinor={balances.availableMinor}
            defaultAccountId={accounts.find((a) => a.isDefault)?.id ?? accounts[0].id}
            accounts={accounts.map((a) => ({
              id: a.id,
              label: `${a.bankName} ····${a.last4} (${a.accountName})`,
              ready: now - a.createdAt.getTime() >= NEW_ACCOUNT_WAIT_MS,
            }))}
          />
        )}
      </section>

      <section aria-labelledby="payouts" className="flex flex-col gap-4">
        <h2 id="payouts" className="text-xl font-semibold">
          Payouts
        </h2>
        {payouts.length === 0 ? (
          <EmptyState title="No payouts yet." className="py-10" />
        ) : (
          <ul className="flex flex-col divide-y rounded-xl border bg-card overflow-hidden">
            {payouts.map((payout) => (
              <li key={payout.id} className="flex flex-wrap items-start justify-between gap-3 p-4 text-sm">
                <div className="flex flex-col gap-0.5">
                  <span className="font-medium tabular-nums">{formatMoney(payout.amountMinor)}</span>
                  <span className="text-muted-foreground">
                    {payout.reference} · {payout.bankName} ····{payout.last4} · {when(payout.createdAt)}
                  </span>
                  <span className={cn(["failed", "rejected"].includes(payout.status) && "text-destructive")}>
                    {PAYOUT_STATUS[payout.status]}
                    {payout.failureReason && `: ${payout.failureReason}`}
                  </span>
                </div>
                {payout.status === "requested" && (
                  <ActionButton
                    action={cancelPayoutAction.bind(null, payout.id)}
                    label="Cancel"
                    pendingLabel="Cancelling…"
                    confirm={`Cancel payout ${payout.reference}? The money goes back to your available balance.`}
                    variant="outline"
                    size="sm"
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="history" className="flex flex-col gap-4">
        <h2 id="history" className="text-xl font-semibold">
          History
        </h2>
        {shown.length === 0 ? (
          <EmptyState title="Sales and payouts will show here." className="py-10" />
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">
                    When
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    What
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Balance
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((entry) => (
                  <tr key={entry.id} className="border-t">
                    <td className="px-4 py-2 whitespace-nowrap text-muted-foreground">{when(entry.createdAt)}</td>
                    <td className="px-4 py-2">{describe(entry)}</td>
                    <td className="px-4 py-2">{BUCKET[entry.bucket]}</td>
                    <td className="px-4 py-2 text-right whitespace-nowrap tabular-nums">
                      {entry.amountMinor > 0 ? "+" : "−"}
                      {formatMoney(Math.abs(entry.amountMinor))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {(page > 1 || more) && (
          <nav aria-label="History pages" className="flex justify-between text-sm">
            {page > 1 ? (
              <Button asChild variant="outline" size="sm">
                <Link href={page === 2 ? "/organizer/wallet" : `/organizer/wallet?page=${page - 1}`}>Newer</Link>
              </Button>
            ) : (
              <span />
            )}
            {more && (
              <Button asChild variant="outline" size="sm">
                <Link href={`/organizer/wallet?page=${page + 1}`}>Older</Link>
              </Button>
            )}
          </nav>
        )}
      </section>
    </div>
  );
}

function Balance({ label, value, note, strong = false }: { label: string; value: number; note: string; strong?: boolean }) {
  return (
    <div className={cn("rounded-xl border p-4", strong && "border-primary/40 bg-primary/5")}>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold">{formatMoney(value)}</dd>
      <dd className="mt-0.5 text-xs text-muted-foreground">{note}</dd>
    </div>
  );
}
