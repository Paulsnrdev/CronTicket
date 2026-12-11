import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { notify } from "@/features/notifications/service";
import { payoutUpdateMessage, type EmailMessage } from "@/lib/email/templates";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { formatMoney } from "@/lib/money";
import type { PaystackTransfers } from "@/lib/paystack";

const { auditLogs, ledgerEntries, organizerProfiles, payoutAccounts, payouts, users } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type PayoutStatus = (typeof schema.payoutStatus.enumValues)[number];

export type PayoutDeps = { transfers: PaystackTransfers; send: (message: EmailMessage) => Promise<void>; appUrl: string };

// Paystack wants transfer references in lowercase letters, digits, "-" and "_" (at least 16 long),
// so the transfer gets its own reference, fixed per payout: a retried send reuses it and Paystack
// refuses to pay it twice. Our "PO-…" reference stays what organizers see.
const TRANSFER_PREFIX = "ct-payout-";
export const transferReference = (payoutId: string) => `${TRANSFER_PREFIX}${payoutId}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Paystack transfer statuses that mean the money didn't (or no longer did) reach the bank.
const FAILED = new Set(["failed", "abandoned", "reversed", "blocked", "rejected"]);

export async function listAdminPayouts(db: Db, statuses: readonly PayoutStatus[] | null) {
  return db
    .select({
      id: payouts.id,
      reference: payouts.reference,
      amountMinor: payouts.amountMinor,
      status: payouts.status,
      failureReason: payouts.failureReason,
      createdAt: payouts.createdAt,
      reviewedAt: payouts.reviewedAt,
      paidAt: payouts.paidAt,
      reviewerName: users.name,
      organizer: { id: organizerProfiles.id, displayName: organizerProfiles.displayName, verificationStatus: organizerProfiles.verificationStatus },
      account: { bankName: payoutAccounts.bankName, accountName: payoutAccounts.accountName, last4: payoutAccounts.accountLast4 },
    })
    .from(payouts)
    .innerJoin(organizerProfiles, eq(organizerProfiles.id, payouts.organizerId))
    .innerJoin(payoutAccounts, eq(payoutAccounts.id, payouts.payoutAccountId))
    .leftJoin(users, eq(users.id, payouts.reviewedBy))
    .where(statuses ? inArray(payouts.status, [...statuses]) : undefined)
    // Work to do oldest first; history newest first.
    .orderBy(statuses?.includes("requested") ? asc(payouts.createdAt) : desc(payouts.createdAt))
    .limit(100);
}

// Moves a payout between statuses only if it's still in one of `from`, so two admins (or an admin
// and a webhook) can't both act on it.
async function move(tx: Tx, payoutId: string, from: PayoutStatus[], set: Partial<typeof payouts.$inferInsert>) {
  const [payout] = await tx
    .update(payouts)
    .set(set)
    .where(and(eq(payouts.id, payoutId), inArray(payouts.status, from)))
    .returning();
  return payout ?? null;
}

// The money goes back to the organizer's available balance. The ledger's unique key allows one
// reversal per payout, whatever path got here.
async function reverse(tx: Tx, payout: typeof payouts.$inferSelect) {
  const base = { organizerId: payout.organizerId, type: "payout_reversal" as const, currency: payout.currency, payoutId: payout.id };
  await tx.insert(ledgerEntries).values([
    { ...base, bucket: "paid_out", amountMinor: -payout.amountMinor },
    { ...base, bucket: "available", amountMinor: payout.amountMinor },
  ]);
}

const audit = (tx: Tx, actorId: string | null, action: string, payoutId: string, metadata: Record<string, unknown> = {}) =>
  tx.insert(auditLogs).values({ actorId, action, targetType: "payout", targetId: payoutId, metadata });

export async function approvePayout(db: Db, actorId: string, payoutId: string, now: Date): Promise<void> {
  await db.transaction(async (tx) => {
    const [owner] = await tx
      .select({ verificationStatus: organizerProfiles.verificationStatus })
      .from(payouts)
      .innerJoin(organizerProfiles, eq(organizerProfiles.id, payouts.organizerId))
      .where(eq(payouts.id, payoutId));
    if (!owner) throw new AppError("NOT_FOUND", "Payout not found.");
    if (owner.verificationStatus !== "verified") throw new AppError("CONFLICT", "This organizer isn't verified any more. Reject the payout.");
    const payout = await move(tx, payoutId, ["requested"], { status: "approved", reviewedBy: actorId, reviewedAt: now });
    if (!payout) throw new AppError("CONFLICT", "Only payouts waiting for approval can be approved.");
    await audit(tx, actorId, "payout.approved", payout.id, { amountMinor: payout.amountMinor });
  });
}

export async function rejectPayout(db: Db, deps: PayoutDeps, actorId: string, payoutId: string, reason: string, now: Date): Promise<void> {
  const payout = await db.transaction(async (tx) => {
    const rejected = await move(tx, payoutId, ["requested", "approved"], { status: "rejected", failureReason: reason, reviewedBy: actorId, reviewedAt: now });
    if (!rejected) throw new AppError("CONFLICT", "Only payouts that haven't been sent can be rejected.");
    await reverse(tx, rejected);
    await audit(tx, actorId, "payout.rejected", rejected.id, { reason });
    return rejected;
  });
  await tellOrganizer(db, deps, payout, "rejected", reason);
}

// Starts the bank transfer for an approved payout. The payout is claimed (approved → processing)
// before Paystack is called; if Paystack doesn't answer clearly it goes back to approved and can be
// sent again safely, because the transfer reference is the same.
export async function sendPayout(db: Db, deps: PayoutDeps, actorId: string, payoutId: string, now: Date): Promise<PayoutStatus> {
  const claimed = await db.transaction(async (tx) => {
    const payout = await move(tx, payoutId, ["approved"], { status: "processing", failureReason: null });
    if (!payout) throw new AppError("CONFLICT", "Only approved payouts can be sent.");
    const [account] = await tx
      .select({ recipientCode: payoutAccounts.paystackRecipientCode })
      .from(payoutAccounts)
      .where(eq(payoutAccounts.id, payout.payoutAccountId));
    if (!account) throw new AppError("CONFLICT", "The payout account is missing.");
    await audit(tx, actorId, "payout.sent", payout.id, { amountMinor: payout.amountMinor });
    return { payout, recipientCode: account.recipientCode };
  });

  const reference = transferReference(claimed.payout.id);
  let sent: { transferCode: string; status: string };
  try {
    sent = await deps.transfers.send({
      reference,
      amountMinor: claimed.payout.amountMinor,
      recipientCode: claimed.recipientCode,
      reason: `CronTicket payout ${claimed.payout.reference}`,
    });
  } catch (error) {
    // The send may have reached Paystack before failing on our side (a timeout), and a retry
    // would then be refused as a duplicate reference, so ask Paystack what it has first.
    const found = await deps.transfers.verify(reference).catch(() => null);
    if (found) return applyTransferStatus(db, deps, claimed.payout.id, found.status, found.transferCode, found.message, now);
    await db.transaction(async (tx) => {
      await move(tx, claimed.payout.id, ["processing"], { status: "approved" });
      await audit(tx, actorId, "payout.send_failed", claimed.payout.id);
    });
    logger.error("Payout transfer not started", { payoutId: claimed.payout.id, error: String(error) });
    throw new AppError("UPSTREAM", "Paystack didn't take the transfer, so nothing was sent. The payout is back to approved: try Send again in a moment.");
  }

  return applyTransferStatus(db, deps, claimed.payout.id, sent.status, sent.transferCode, null, now);
}

// Paystack's verified status of a payout's transfer, from the webhook or an admin's "Check" click.
// Only references we made are looked at; everything else is ignored.
export async function settleTransfer(db: Db, deps: PayoutDeps, reference: string, now: Date): Promise<PayoutStatus | null> {
  if (!reference.startsWith(TRANSFER_PREFIX)) return null;
  const payoutId = reference.slice(TRANSFER_PREFIX.length);
  if (!UUID.test(payoutId)) return null;
  const [known] = await db.select({ id: payouts.id }).from(payouts).where(eq(payouts.id, payoutId));
  if (!known) return null;
  const transfer = await deps.transfers.verify(reference);
  return applyTransferStatus(db, deps, payoutId, transfer.status, transfer.transferCode, transfer.message, now);
}

async function applyTransferStatus(
  db: Db,
  deps: PayoutDeps,
  payoutId: string,
  status: string,
  transferCode: string,
  message: string | null,
  now: Date,
): Promise<PayoutStatus> {
  if (status === "success") {
    // From approved too: a send that timed out on our side may still have gone through.
    const paid = await db.transaction(async (tx) => {
      const payout = await move(tx, payoutId, ["approved", "processing"], { status: "paid", paystackTransferCode: transferCode, paidAt: now, failureReason: null });
      if (payout) await audit(tx, null, "payout.paid", payout.id);
      return payout;
    });
    if (paid) await tellOrganizer(db, deps, paid, "paid", null);
    return currentStatus(db, payoutId);
  }

  if (FAILED.has(status)) {
    const reason = message ?? (status === "reversed" ? "The bank returned the transfer." : "The bank transfer didn't go through.");
    // "reversed" can come after "success": the bank sent the money back.
    const failed = await db.transaction(async (tx) => {
      const payout = await move(tx, payoutId, ["approved", "processing", "paid"], { status: "failed", paystackTransferCode: transferCode, failureReason: reason });
      if (payout) {
        await reverse(tx, payout);
        await audit(tx, null, "payout.failed", payout.id, { paystackStatus: status });
      }
      return payout;
    });
    if (failed) await tellOrganizer(db, deps, failed, "failed", reason);
    return currentStatus(db, payoutId);
  }

  // Still under way. "otp" means Paystack is holding it for a code sent to the business phone.
  await db
    .update(payouts)
    .set({
      paystackTransferCode: transferCode,
      failureReason: status === "otp" ? "Paystack is waiting for a transfer OTP. Turn off OTP for transfers in the Paystack dashboard, then check again." : null,
    })
    .where(and(eq(payouts.id, payoutId), eq(payouts.status, "processing")));
  return currentStatus(db, payoutId);
}

async function currentStatus(db: Db, payoutId: string): Promise<PayoutStatus> {
  const [row] = await db.select({ status: payouts.status }).from(payouts).where(eq(payouts.id, payoutId));
  if (!row) throw new AppError("NOT_FOUND", "Payout not found.");
  return row.status;
}

// Email and in-app notice to the organizer's account. Never throws: the payout has already changed.
async function tellOrganizer(db: Db, deps: PayoutDeps, payout: typeof payouts.$inferSelect, outcome: "paid" | "failed" | "rejected", reason: string | null) {
  try {
    const [row] = await db
      .select({ userId: organizerProfiles.userId, name: organizerProfiles.displayName, email: organizerProfiles.email, bankName: payoutAccounts.bankName, last4: payoutAccounts.accountLast4 })
      .from(organizerProfiles)
      .innerJoin(payoutAccounts, eq(payoutAccounts.id, payout.payoutAccountId))
      .where(eq(organizerProfiles.id, payout.organizerId));
    if (!row) return;
    const amount = formatMoney(payout.amountMinor, payout.currency);
    const titles = { paid: `${amount} is on its way to your bank`, failed: `Your ${amount} payout didn't go through`, rejected: `Your ${amount} payout wasn't approved` };
    await notify(db, row.userId, {
      type: "payout_update",
      title: titles[outcome],
      body: reason ? `${payout.reference} · ${reason}` : `${payout.reference} · ${row.bankName} ····${row.last4}`,
      link: "/organizer/wallet",
    });
    await deps.send(
      payoutUpdateMessage({
        to: row.email,
        name: row.name,
        reference: payout.reference,
        amount,
        account: `${row.bankName} ····${row.last4}`,
        outcome,
        reason,
        url: new URL("/organizer/wallet", deps.appUrl).toString(),
      }),
    );
  } catch (error) {
    logger.error("Payout update not sent to the organizer", { payoutId: payout.id, error: String(error) });
  }
}
