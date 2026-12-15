import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { ActionButton } from "@/components/shared/action-button";
import { PageSkeleton } from "@/components/shared/skeletons";
import { getDb } from "@/db";
import { approvePayoutAction, checkPayoutAction, sendPayoutAction } from "@/features/admin/actions";
import { RejectPayoutForm } from "@/features/admin/components/reject-payout-form";
import { listAdminPayouts } from "@/features/admin/payouts";
import { PAYOUT_VIEWS, readPayoutView } from "@/features/admin/schemas";
import { formatDate, formatTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Payouts" };

const TZ = "Africa/Lagos";

const STATUS = {
  requested: "Waiting for approval",
  approved: "Approved, not sent",
  processing: "Sending",
  paid: "Paid",
  failed: "Failed, returned to balance",
  rejected: "Rejected, returned to balance",
  cancelled: "Cancelled by organizer",
} as const;

export default function AdminPayoutsPage(props: PageProps<"/ocean/payouts">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Payouts searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Payouts({ searchParams }: Pick<PageProps<"/ocean/payouts">, "searchParams">) {
  await requireArea("admin");
  const view = readPayoutView(await searchParams);
  const payouts = await listAdminPayouts(getDb(), PAYOUT_VIEWS[view].statuses);
  const when = (date: Date) => `${formatDate(date, TZ)}, ${formatTime(date, TZ)}`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Payouts</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Approve a request, then send it. Sending pays from the Paystack balance to the organizer&apos;s bank.
        </p>
      </div>

      <nav aria-label="Payout views" className="flex flex-wrap gap-2">
        {Object.entries(PAYOUT_VIEWS).map(([key, { label }]) => (
          <Link
            key={key}
            href={key === "open" ? "/ocean/payouts" : `/ocean/payouts?view=${key}`}
            aria-current={key === view ? "page" : undefined}
            className={cn("inline-flex h-9 items-center rounded-md border px-3.5 text-sm font-medium", key === view ? "border-foreground bg-foreground text-background" : "bg-card hover:border-foreground/30")}
          >
            {label}
          </Link>
        ))}
      </nav>

      {payouts.length === 0 ? (
        <EmptyState title={view === "open" ? "No payouts waiting" : "No payouts here"} className="py-10" />
      ) : (
        <ul className="flex flex-col divide-y rounded-xl border bg-card overflow-hidden">
          {payouts.map((payout) => (
            <li key={payout.id} className="flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-lg font-semibold">{formatMoney(payout.amountMinor)}</span>
                  <span className="text-sm">
                    {payout.organizer.displayName}
                    {payout.organizer.verificationStatus !== "verified" && <span className="ml-2 text-xs font-semibold text-destructive">Not verified</span>}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {payout.account.bankName} ····{payout.account.last4} · {payout.account.accountName}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {payout.reference} · requested {when(payout.createdAt)}
                    {payout.reviewerName && payout.reviewedAt && ` · reviewed by ${payout.reviewerName}, ${when(payout.reviewedAt)}`}
                    {payout.paidAt && ` · paid ${when(payout.paidAt)}`}
                  </span>
                </div>
                <span className={cn("text-sm font-medium", ["failed", "rejected"].includes(payout.status) && "text-destructive")}>{STATUS[payout.status]}</span>
              </div>

              {payout.failureReason && <p className="text-sm text-muted-foreground">{payout.failureReason}</p>}

              {payout.status === "requested" && (
                <ActionButton action={approvePayoutAction.bind(null, payout.id)} label="Approve" pendingLabel="Approving…" size="sm" success="Approved. Send it when ready." />
              )}
              {payout.status === "approved" && (
                <ActionButton
                  action={sendPayoutAction.bind(null, payout.id)}
                  label="Send"
                  pendingLabel="Sending…"
                  size="sm"
                  confirm={`Send ${formatMoney(payout.amountMinor)} to ${payout.account.accountName} now? This moves real money from the Paystack balance.`}
                  success="Sent to Paystack."
                />
              )}
              {payout.status === "processing" && (
                <ActionButton
                  action={checkPayoutAction.bind(null, payout.id)}
                  label="Check with Paystack"
                  pendingLabel="Checking…"
                  size="sm"
                  variant="outline"
                  success="Updated from Paystack."
                />
              )}
              {(payout.status === "requested" || payout.status === "approved") && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-muted-foreground">Reject…</summary>
                  <div className="mt-3">
                    <RejectPayoutForm payoutId={payout.id} />
                  </div>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
