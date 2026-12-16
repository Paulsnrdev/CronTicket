import { BanknoteIcon, ClockIcon, LandmarkIcon, SendIcon, WalletIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ActionButton } from "@/components/shared/action-button";
import { PageSkeleton } from "@/components/shared/skeletons";
import { StatCard } from "@/components/shared/stat-card";
import { StatusPill } from "@/components/shared/status-pill";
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

export const metadata: Metadata = { title: "Wallet" };

const TZ = "Africa/Lagos";
const PAYOUT_STATUS = {
  requested: { label: "Waiting for approval", tone: "primary" },
  approved: { label: "Approved", tone: "primary" },
  processing: { label: "Sending", tone: "primary" },
  paid: { label: "Paid", tone: "success" },
  failed: { label: "Failed, returned to your balance", tone: "destructive" },
  rejected: { label: "Not approved, returned to your balance", tone: "destructive" },
  cancelled: { label: "Cancelled", tone: "muted" },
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
          <h1 className="text-3xl font-bold">Wallet</h1>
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

      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Available" value={formatMoney(balances.availableMinor)} detail="Ready to pay out" icon={WalletIcon} />
        <StatCard label="Pending" value={formatMoney(balances.pendingMinor)} detail="Waiting for settlement" icon={ClockIcon} />
        <StatCard label="On its way" value={formatMoney(balances.onTheWayMinor)} detail="Requested payouts" icon={SendIcon} />
        <StatCard label="Paid out" value={formatMoney(balances.paidOutMinor)} detail="Sent to your bank" icon={LandmarkIcon} />
      </dl>

      <section aria-labelledby="request" className="flex flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6">
        <h2 id="request" className="text-lg font-semibold">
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

      <section aria-labelledby="payouts" className="flex flex-col gap-3">
        <h2 id="payouts" className="text-lg font-semibold">
          Payouts
        </h2>
        {payouts.length === 0 ? (
          <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">No payouts yet.</p>
        ) : (
          <ul className="flex flex-col divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
            {payouts.map((payout) => (
              <li key={payout.id} className="flex flex-wrap items-start justify-between gap-3 p-4 text-sm sm:px-5">
                <div className="flex min-w-0 flex-col items-start gap-1.5">
                  <span className="text-base font-bold tabular-nums">{formatMoney(payout.amountMinor)}</span>
                  <span className="text-muted-foreground">
                    {payout.reference} · {payout.bankName} ····{payout.last4} · {when(payout.createdAt)}
                  </span>
                  <StatusPill tone={PAYOUT_STATUS[payout.status].tone}>{PAYOUT_STATUS[payout.status].label}</StatusPill>
                  {payout.failureReason && <span className="text-muted-foreground">{payout.failureReason}</span>}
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

      <section aria-labelledby="history" className="flex flex-col gap-3">
        <h2 id="history" className="text-lg font-semibold">
          History
        </h2>
        {shown.length === 0 ? (
          <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">Sales and payouts will show here.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl bg-card ring-1 ring-foreground/10">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    When
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    What
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Balance
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((entry) => (
                  <tr key={entry.id} className="border-t">
                    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{when(entry.createdAt)}</td>
                    <td className="px-4 py-3">{describe(entry)}</td>
                    <td className="px-4 py-3">{BUCKET[entry.bucket]}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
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
