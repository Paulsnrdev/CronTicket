import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ActionButton } from "@/components/shared/action-button";
import { PageSkeleton } from "@/components/shared/skeletons";
import { StatusPill } from "@/components/shared/status-pill";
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

const TONE = {
  requested: "primary",
  approved: "primary",
  processing: "primary",
  paid: "success",
  failed: "destructive",
  rejected: "destructive",
  cancelled: "muted",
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
        <h1 className="text-3xl font-bold">Payouts</h1>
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
            className={cn("rounded-full px-3.5 py-1.5 text-sm font-medium ring-1", key === view ? "bg-foreground text-background ring-foreground" : "bg-card ring-foreground/10 hover:bg-muted")}
          >
            {label}
          </Link>
        ))}
      </nav>

      {payouts.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          {view === "open" ? "No payouts waiting." : "No payouts here."}
        </p>
      ) : (
        <ul className="flex flex-col divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
          {payouts.map((payout) => (
            <li key={payout.id} className="flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-xl font-bold tabular-nums">{formatMoney(payout.amountMinor)}</span>
                  <span className="text-sm">
                    {payout.organizer.displayName}
                    {payout.organizer.verificationStatus !== "verified" && (
                      <span className="ml-2">
                        <StatusPill tone="destructive">Not verified</StatusPill>
                      </span>
                    )}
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
                <StatusPill tone={TONE[payout.status]}>{STATUS[payout.status]}</StatusPill>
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
