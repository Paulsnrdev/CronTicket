import { ArrowLeftIcon, LandmarkIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ActionButton } from "@/components/shared/action-button";
import { PageSkeleton } from "@/components/shared/skeletons";
import { StatusPill } from "@/components/shared/status-pill";
import { getDb } from "@/db";
import { requireOrganizer } from "@/features/organizers/queries";
import { removeAccountAction, setDefaultAccountAction } from "@/features/wallet/actions";
import { MAX_ACCOUNTS, NEW_ACCOUNT_WAIT_MS } from "@/features/wallet/accounts";
import { getBanks } from "@/features/wallet/banks";
import { AccountForm } from "@/features/wallet/components/account-form";
import { listPayoutAccounts } from "@/features/wallet/queries";
import { formatDate, formatTime } from "@/lib/dates";
import { logger } from "@/lib/logger";

export const metadata: Metadata = { title: "Payout accounts" };

const TZ = "Africa/Lagos";

export default function AccountsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Accounts />
    </Suspense>
  );
}

// Paystack's bank list; without it the page still shows the saved accounts.
async function loadBanks() {
  try {
    return await getBanks();
  } catch (error) {
    logger.warn("Bank list unavailable", { error: String(error) });
    return null;
  }
}

async function Accounts() {
  const { organizer } = await requireOrganizer();
  const [accounts, banks] = await Promise.all([listPayoutAccounts(getDb(), organizer.id), loadBanks()]);
  const now = new Date().getTime();

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <div className="flex flex-col gap-2">
        <Link href="/organizer/wallet" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon className="size-4" aria-hidden />
          Wallet
        </Link>
        <h1 className="text-3xl font-bold">Payout accounts</h1>
        <p className="text-sm text-muted-foreground">
          Nigerian bank accounts in naira. We email you whenever one is added, and a new account can receive payouts 24 hours after it&apos;s added.
        </p>
      </div>

      {accounts.length > 0 && (
        <ul className="flex flex-col divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
          {accounts.map((account) => {
            const readyAt = new Date(account.createdAt.getTime() + NEW_ACCOUNT_WAIT_MS);
            return (
              <li key={account.id} className="flex flex-wrap items-start gap-3 p-4 text-sm sm:px-5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted" aria-hidden>
                  <LandmarkIcon className="size-5 text-primary" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-2 font-medium">
                    {account.accountName}
                    {account.isDefault && <StatusPill tone="success">Default</StatusPill>}
                  </span>
                  <span className="text-muted-foreground">
                    {account.bankName} ····{account.last4}
                  </span>
                  {readyAt.getTime() > now && (
                    <span className="text-muted-foreground">
                      Can receive payouts from {formatDate(readyAt, TZ)}, {formatTime(readyAt, TZ)}
                    </span>
                  )}
                </div>
                <div className="flex gap-2">
                  {!account.isDefault && (
                    <ActionButton action={setDefaultAccountAction.bind(null, account.id)} label="Make default" pendingLabel="Saving…" variant="outline" size="sm" />
                  )}
                  <ActionButton
                    action={removeAccountAction.bind(null, account.id)}
                    label="Remove"
                    pendingLabel="Removing…"
                    confirm={`Remove ${account.bankName} ····${account.last4}?`}
                    variant="outline"
                    size="sm"
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <section aria-labelledby="add" className="flex flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6">
        <h2 id="add" className="text-lg font-semibold">
          Add an account
        </h2>
        {accounts.length >= MAX_ACCOUNTS ? (
          <p className="text-sm text-muted-foreground">You have {MAX_ACCOUNTS} accounts, the most allowed. Remove one to add another.</p>
        ) : banks ? (
          <AccountForm banks={banks} />
        ) : (
          <p className="text-sm text-muted-foreground">We couldn&apos;t load the list of banks just now. Reload the page to try again.</p>
        )}
      </section>
    </div>
  );
}
