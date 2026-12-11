import { and, eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { randomCode } from "@/lib/codes";
import { AppError } from "@/lib/errors";

import { NEW_ACCOUNT_WAIT_MS } from "./accounts";
import { MIN_PAYOUT_MINOR, type PayoutRequest } from "./schemas";

const { auditLogs, ledgerEntries, organizerProfiles, payoutAccounts, payouts } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export async function bucketTotal(db: Db, organizerId: string, bucket: "pending" | "available" | "paid_out"): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`coalesce(sum(${ledgerEntries.amountMinor}), 0)::bigint`.mapWith(Number) })
    .from(ledgerEntries)
    .where(and(eq(ledgerEntries.organizerId, organizerId), eq(ledgerEntries.bucket, bucket)));
  return row.total;
}

// Asks for part or all of the available balance. The money leaves "available" straight away (to
// paid_out, shown as "on its way" until it's sent), so it can't be requested twice; an admin then
// approves and sends it (Phase 8). Requests for one organizer run one at a time, behind a lock on
// their profile row, so two at once can't both spend the same balance.
export async function requestPayout(
  db: Db,
  actor: { id: string; emailVerified: boolean },
  organizerId: string,
  input: PayoutRequest,
  now: Date,
): Promise<{ id: string; reference: string }> {
  if (!actor.emailVerified) throw new AppError("FORBIDDEN", "Confirm your email address before requesting a payout.");
  if (input.amountMinor < MIN_PAYOUT_MINOR) throw new AppError("VALIDATION_ERROR", "Below the minimum payout.", { amount: ["Below the minimum payout."] });

  return db.transaction(async (tx) => {
    const [organizer] = await tx
      .select({ verificationStatus: organizerProfiles.verificationStatus })
      .from(organizerProfiles)
      .where(eq(organizerProfiles.id, organizerId))
      .for("update");
    if (!organizer) throw new AppError("NOT_FOUND", "Organizer not found.");
    if (organizer.verificationStatus !== "verified") throw new AppError("FORBIDDEN", "Payouts open once your organizer profile is verified.");

    const [account] = await tx
      .select({ id: payoutAccounts.id, createdAt: payoutAccounts.createdAt })
      .from(payoutAccounts)
      .where(and(eq(payoutAccounts.id, input.accountId), eq(payoutAccounts.organizerId, organizerId)));
    if (!account) throw new AppError("VALIDATION_ERROR", "Choose an account.", { accountId: ["Choose one of your accounts."] });
    if (now.getTime() - account.createdAt.getTime() < NEW_ACCOUNT_WAIT_MS) {
      const message = "This account was added less than 24 hours ago. For your security, it can receive payouts after that.";
      throw new AppError("VALIDATION_ERROR", message, { accountId: [message] });
    }

    const available = await bucketTotal(tx, organizerId, "available");
    if (input.amountMinor > available) {
      const message = available > 0 ? "That's more than your available balance." : "You have no available balance yet.";
      throw new AppError("VALIDATION_ERROR", message, { amount: [message] });
    }

    const [payout] = await tx
      .insert(payouts)
      .values({ organizerId, payoutAccountId: account.id, amountMinor: input.amountMinor, currency: "NGN", reference: `PO-${randomCode(10)}` })
      .returning({ id: payouts.id, reference: payouts.reference });
    const base = { organizerId, type: "payout" as const, currency: "NGN", payoutId: payout.id };
    await tx.insert(ledgerEntries).values([
      { ...base, bucket: "available", amountMinor: -input.amountMinor },
      { ...base, bucket: "paid_out", amountMinor: input.amountMinor },
    ]);
    await tx.insert(auditLogs).values({ actorId: actor.id, action: "payout.requested", targetType: "payout", targetId: payout.id, metadata: { amountMinor: input.amountMinor } });
    return payout;
  });
}

// Withdraws a request nobody has acted on yet; the money goes back to available.
export async function cancelPayout(db: Db, actorId: string, organizerId: string, payoutId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [payout] = await tx
      .update(payouts)
      .set({ status: "cancelled" })
      .where(and(eq(payouts.id, payoutId), eq(payouts.organizerId, organizerId), eq(payouts.status, "requested")))
      .returning({ id: payouts.id, amountMinor: payouts.amountMinor, currency: payouts.currency });
    if (!payout) throw new AppError("CONFLICT", "This payout can't be cancelled: it's already being processed, or it isn't yours.");

    const base = { organizerId, type: "payout_reversal" as const, currency: payout.currency, payoutId: payout.id };
    await tx.insert(ledgerEntries).values([
      { ...base, bucket: "paid_out", amountMinor: -payout.amountMinor },
      { ...base, bucket: "available", amountMinor: payout.amountMinor },
    ]);
    await tx.insert(auditLogs).values({ actorId, action: "payout.cancelled", targetType: "payout", targetId: payout.id, metadata: { amountMinor: payout.amountMinor } });
  });
}
