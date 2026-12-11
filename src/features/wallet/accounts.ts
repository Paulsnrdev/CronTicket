import { and, count, desc, eq, ne } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { payoutAccountAddedMessage, type EmailMessage } from "@/lib/email/templates";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { PaystackBanks } from "@/lib/paystack";

const { auditLogs, payoutAccounts, payouts } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export type AccountDeps = {
  banks: PaystackBanks;
  send: (message: EmailMessage) => Promise<void>;
  appUrl: string;
};

export const MAX_ACCOUNTS = 5;
// A new account can't receive a payout until this has passed (decided 2026-12-11).
export const NEW_ACCOUNT_WAIT_MS = 24 * 60 * 60 * 1000;

function fieldError(field: string, message: string): never {
  throw new AppError("VALIDATION_ERROR", message, { [field]: [message] });
}

// The bank's own name for the account, so the organizer can see it's theirs before saving.
export async function checkAccount(banks: PaystackBanks, input: { bankCode: string; accountNumber: string }) {
  const bank = (await banks.listBanks()).find((b) => b.code === input.bankCode);
  if (!bank) fieldError("bankCode", "Choose your bank.");
  try {
    const { accountName } = await banks.resolveAccount(input.accountNumber, bank.code);
    return { bankName: bank.name, accountName };
  } catch (error) {
    if (error instanceof AppError && error.code === "UPSTREAM") {
      fieldError("accountNumber", "We couldn't confirm that account. Check the number and the bank, then try again.");
    }
    throw error;
  }
}

// Adds a bank account for payouts. The name comes from the bank, never from the form; only the
// last four digits are stored, and Paystack keeps the rest behind the recipient code.
export async function addPayoutAccount(
  db: Db,
  deps: AccountDeps,
  actor: { id: string; name: string; email: string },
  organizerId: string,
  input: { bankCode: string; accountNumber: string },
): Promise<{ id: string }> {
  const [existing] = await db.select({ value: count() }).from(payoutAccounts).where(eq(payoutAccounts.organizerId, organizerId));
  if (existing.value >= MAX_ACCOUNTS) throw new AppError("CONFLICT", `You can keep up to ${MAX_ACCOUNTS} accounts. Remove one first.`);

  const { bankName, accountName } = await checkAccount(deps.banks, input);
  const { recipientCode } = await deps.banks.createRecipient({ name: accountName, accountNumber: input.accountNumber, bankCode: input.bankCode });

  // Paystack gives the same recipient for the same account, so a match means it's already linked.
  const [linked] = await db.select({ organizerId: payoutAccounts.organizerId }).from(payoutAccounts).where(eq(payoutAccounts.paystackRecipientCode, recipientCode));
  if (linked) {
    fieldError(
      "accountNumber",
      linked.organizerId === organizerId ? "You've already added this account." : "This account is linked to another organizer profile. Contact support if it's yours.",
    );
  }

  const account = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(payoutAccounts)
      .values({
        organizerId,
        bankCode: input.bankCode,
        bankName,
        accountName,
        accountLast4: input.accountNumber.slice(-4),
        paystackRecipientCode: recipientCode,
        // The first account is where payouts go by default.
        isDefault: existing.value === 0,
      })
      .returning({ id: payoutAccounts.id });
    await tx.insert(auditLogs).values({ actorId: actor.id, action: "payout_account.added", targetType: "payout_account", targetId: row.id, metadata: { bankName, last4: input.accountNumber.slice(-4) } });
    return row;
  });

  await deps
    .send(payoutAccountAddedMessage({ to: actor.email, name: actor.name, bankName, accountName, last4: input.accountNumber.slice(-4), url: `${deps.appUrl}/organizer/wallet/accounts` }))
    .catch((error: unknown) => logger.error("Payout account alert not sent", { accountId: account.id, error: String(error) }));
  return account;
}

export async function setDefaultAccount(db: Db, organizerId: string, accountId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [account] = await tx.select({ id: payoutAccounts.id }).from(payoutAccounts).where(and(eq(payoutAccounts.id, accountId), eq(payoutAccounts.organizerId, organizerId)));
    if (!account) throw new AppError("NOT_FOUND", "Account not found.");
    // One default per organizer (a partial unique index): clear the old one first.
    await tx.update(payoutAccounts).set({ isDefault: false }).where(and(eq(payoutAccounts.organizerId, organizerId), eq(payoutAccounts.isDefault, true)));
    await tx.update(payoutAccounts).set({ isDefault: true }).where(eq(payoutAccounts.id, account.id));
  });
}

// An account that has received a payout stays, as the payout record points at it.
export async function removeAccount(db: Db, actorId: string, organizerId: string, accountId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [account] = await tx.select().from(payoutAccounts).where(and(eq(payoutAccounts.id, accountId), eq(payoutAccounts.organizerId, organizerId)));
    if (!account) throw new AppError("NOT_FOUND", "Account not found.");
    const [used] = await tx.select({ id: payouts.id }).from(payouts).where(eq(payouts.payoutAccountId, account.id)).limit(1);
    if (used) throw new AppError("CONFLICT", "This account has payouts on record, so it can't be removed. Make another account your default instead.");

    await tx.delete(payoutAccounts).where(eq(payoutAccounts.id, account.id));
    if (account.isDefault) {
      const [next] = await tx.select({ id: payoutAccounts.id }).from(payoutAccounts).where(and(eq(payoutAccounts.organizerId, organizerId), ne(payoutAccounts.id, account.id))).orderBy(desc(payoutAccounts.createdAt)).limit(1);
      if (next) await tx.update(payoutAccounts).set({ isDefault: true }).where(eq(payoutAccounts.id, next.id));
    }
    await tx.insert(auditLogs).values({ actorId, action: "payout_account.removed", targetType: "payout_account", targetId: account.id, metadata: { bankName: account.bankName, last4: account.accountLast4 } });
  });
}
