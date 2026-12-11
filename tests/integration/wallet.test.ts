import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { auditLogs, bookingReservations, events, ledgerEntries, organizerProfiles, payments, payoutAccounts, platformSettings, promoCodes, ticketTiers } from "@/db/schema";
import { DEFAULT_PAYSTACK_FEE } from "@/features/checkout/pricing";
import { startCheckout } from "@/features/checkout/service";
import { fulfilPayment } from "@/features/payments/fulfilment";
import { HOLD_MS } from "@/features/reservations/service";
import { addPayoutAccount, MAX_ACCOUNTS, removeAccount, setDefaultAccount, type AccountDeps } from "@/features/wallet/accounts";
import { cancelPayout, requestPayout } from "@/features/wallet/payouts";
import { walletBalances } from "@/features/wallet/queries";
import { payoutRequestSchema } from "@/features/wallet/schemas";
import { releaseSettlements } from "@/features/wallet/settlement";
import { AppError } from "@/lib/errors";
import type { EmailMessage } from "@/lib/email/templates";

import { createEvent, createOrganizer, createUser } from "../helpers/factories";
import { fakePaystack } from "../helpers/fake-paystack";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;

beforeAll(async () => {
  ({ db } = await createTestDb());
  // The live commission: 4.5% + ₦100 per paid ticket.
  await db.insert(platformSettings).values([
    { key: "commission_rate_bps", value: 450 },
    { key: "commission_flat_minor", value: 10_000 },
    { key: "paystack_fee", value: DEFAULT_PAYSTACK_FEE },
  ]);
});

const errorOf = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: { code?: string; fields?: Record<string, string[]> }) => ({ code: error.code, fields: Object.keys(error.fields ?? {}) }),
  );

// A real sale through checkout and fulfilment, paid at `paidAt`, so the ledger entries come from
// the production code path.
async function sell(eventId: string, opts: { units: number; priceMinor: number; paidAt: Date; promo?: boolean }) {
  const [tier] = await db.insert(ticketTiers).values({ eventId, name: `Tier ${opts.priceMinor}`, priceMinor: opts.priceMinor, quantity: 100 }).returning();
  if (opts.promo) await db.insert(promoCodes).values({ eventId, code: "LAGOS10", type: "percent", value: 10 }).onConflictDoNothing();
  const [hold] = await db
    .insert(bookingReservations)
    .values({ eventId, items: [{ tierId: tier.id, quantity: opts.units }], expiresAt: new Date(opts.paidAt.getTime() + HOLD_MS) })
    .returning();
  const paystack = fakePaystack();
  const deps = { paystack, convertHold: async () => {}, releaseHold: async () => {}, orderPaid: () => {} };
  await startCheckout(
    db,
    { ...deps, secret: "s".repeat(32), appUrl: "https://cronticket.test" },
    { reservationId: hold.id, buyerName: "Tunde Bakare", buyerEmail: "tunde@example.com", buyerPhone: "+2348098765432", promoCode: opts.promo ? "LAGOS10" : undefined, userId: null },
    opts.paidAt,
  );
  const [payment] = await db.select().from(payments).where(eq(payments.reference, paystack.initialized[0].reference));
  paystack.pay(payment.reference, payment.amountMinor);
  expect(await fulfilPayment(db, deps, payment.reference, opts.paidAt)).toBe("paid");
}

// A verified organizer with an account old enough to be paid into.
async function payableOrganizer(organizerId: string, now: Date) {
  await db.update(organizerProfiles).set({ verificationStatus: "verified" }).where(eq(organizerProfiles.id, organizerId));
  const [account] = await db
    .insert(payoutAccounts)
    .values({
      organizerId,
      bankCode: "058",
      bankName: "Guaranty Trust Bank",
      accountName: "LAGOS LIVE LTD",
      accountLast4: "1234",
      paystackRecipientCode: `RCP_${crypto.randomUUID()}`,
      isDefault: true,
      createdAt: new Date(now.getTime() - 25 * 60 * 60 * 1000),
    })
    .returning();
  return account;
}

const verifiedActor = async () => ({ ...(await createUser(db)), emailVerified: true });

describe("the wallet, against hand-calculated balances", () => {
  it("credits sales as pending, releases them on the next business day, and pays out only what's available", async () => {
    const { event, organizer } = await createEvent(db);
    const actor = await verifiedActor();

    // A, Monday 1 March: 2 × ₦10,000, buyer pays the fees → organizer +₦20,000.
    await sell(event.id, { units: 2, priceMinor: 1_000_000, paidAt: new Date("2027-03-01T10:00:00Z") });
    // B, Tuesday 2 March: 1 × ₦10,000 with the commission absorbed:
    //    4.5% of ₦10,000 = ₦450, + ₦100 = ₦550 → organizer +₦9,450.
    await db.update(events).set({ feeBearer: "organizer" }).where(eq(events.id, event.id));
    await sell(event.id, { units: 1, priceMinor: 1_000_000, paidAt: new Date("2027-03-02T10:00:00Z") });
    // C, Friday 5 March: 3 × ₦5,000 with 10% off, buyer pays the fees → ₦15,000 − ₦1,500 = +₦13,500.
    await db.update(events).set({ feeBearer: "buyer" }).where(eq(events.id, event.id));
    await sell(event.id, { units: 3, priceMinor: 500_000, paidAt: new Date("2027-03-05T10:00:00Z"), promo: true });

    // Everything starts pending: ₦20,000 + ₦9,450 + ₦13,500 = ₦42,950.
    expect(await walletBalances(db, organizer.id)).toEqual({ pendingMinor: 4_295_000, availableMinor: 0, onTheWayMinor: 0, paidOutMinor: 0 });

    // Friday noon: A (available Tuesday) and B (Wednesday) are released; C waits for Monday.
    const friday = new Date("2027-03-05T12:00:00Z");
    expect(await releaseSettlements(db, friday)).toBe(2);
    expect(await releaseSettlements(db, friday)).toBe(0);
    expect(await walletBalances(db, organizer.id)).toEqual({ pendingMinor: 1_350_000, availableMinor: 2_945_000, onTheWayMinor: 0, paidOutMinor: 0 });

    // Request ₦20,000: it leaves available at once and shows as on its way.
    const account = await payableOrganizer(organizer.id, friday);
    const payout = await requestPayout(db, actor, organizer.id, { accountId: account.id, amountMinor: 2_000_000 }, friday);
    expect(payout.reference).toMatch(/^PO-/);
    expect(await walletBalances(db, organizer.id)).toEqual({ pendingMinor: 1_350_000, availableMinor: 945_000, onTheWayMinor: 2_000_000, paidOutMinor: 0 });

    // ₦10,000 more is above the ₦9,450 left.
    expect(await errorOf(requestPayout(db, actor, organizer.id, { accountId: account.id, amountMinor: 1_000_000 }, friday))).toEqual({ code: "VALIDATION_ERROR", fields: ["amount"] });

    // Cancelling puts the ₦20,000 back; cancelling twice does nothing more.
    await cancelPayout(db, actor.id, organizer.id, payout.id);
    expect((await errorOf(cancelPayout(db, actor.id, organizer.id, payout.id)))?.code).toBe("CONFLICT");
    expect(await walletBalances(db, organizer.id)).toEqual({ pendingMinor: 1_350_000, availableMinor: 2_945_000, onTheWayMinor: 0, paidOutMinor: 0 });

    // Two ₦20,000 requests at once against ₦29,450: exactly one goes through.
    const both = await Promise.allSettled([
      requestPayout(db, actor, organizer.id, { accountId: account.id, amountMinor: 2_000_000 }, friday),
      requestPayout(db, actor, organizer.id, { accountId: account.id, amountMinor: 2_000_000 }, friday),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await walletBalances(db, organizer.id)).toEqual({ pendingMinor: 1_350_000, availableMinor: 945_000, onTheWayMinor: 2_000_000, paidOutMinor: 0 });

    // Monday: C is released.
    expect(await releaseSettlements(db, new Date("2027-03-08T09:00:00Z"))).toBe(1);
    expect(await walletBalances(db, organizer.id)).toEqual({ pendingMinor: 0, availableMinor: 2_295_000, onTheWayMinor: 2_000_000, paidOutMinor: 0 });

    // Every kobo credited is in exactly one bucket.
    const entries = await db.select().from(ledgerEntries).where(eq(ledgerEntries.organizerId, organizer.id));
    expect(entries.reduce((sum, e) => sum + e.amountMinor, 0)).toBe(4_295_000);
    expect((await db.select().from(auditLogs).where(eq(auditLogs.actorId, actor.id))).map((a) => a.action).sort()).toEqual([
      "payout.cancelled",
      "payout.requested",
      "payout.requested",
    ]);
  });
});

describe("payout requests", () => {
  it("are only for verified organizers, confirmed emails, their own settled accounts and at least ₦1,000", async () => {
    const { event, organizer } = await createEvent(db);
    await sell(event.id, { units: 1, priceMinor: 1_000_000, paidAt: new Date("2027-03-01T10:00:00Z") });
    const now = new Date("2027-03-03T12:00:00Z");
    await releaseSettlements(db, now);
    const actor = await verifiedActor();
    const request = (accountId: string, amountMinor = 500_000, who = actor) => requestPayout(db, who, organizer.id, { accountId, amountMinor }, now);

    const account = await payableOrganizer(organizer.id, now);
    await db.update(organizerProfiles).set({ verificationStatus: "pending" }).where(eq(organizerProfiles.id, organizer.id));
    expect((await errorOf(request(account.id)))?.code).toBe("FORBIDDEN");
    await db.update(organizerProfiles).set({ verificationStatus: "verified" }).where(eq(organizerProfiles.id, organizer.id));
    expect((await errorOf(request(account.id, 500_000, { ...actor, emailVerified: false })))?.code).toBe("FORBIDDEN");

    // An account added an hour ago has to wait out its 24 hours.
    const [fresh] = await db
      .insert(payoutAccounts)
      .values({ organizerId: organizer.id, bankCode: "044", bankName: "Access Bank", accountName: "ADA OBI", accountLast4: "9876", paystackRecipientCode: "RCP_fresh", createdAt: new Date(now.getTime() - 60 * 60 * 1000) })
      .returning();
    expect(await errorOf(request(fresh.id))).toEqual({ code: "VALIDATION_ERROR", fields: ["accountId"] });

    // Someone else's account can't be chosen.
    const other = await createOrganizer(db);
    const theirs = await payableOrganizer(other.id, now);
    expect(await errorOf(request(theirs.id))).toEqual({ code: "VALIDATION_ERROR", fields: ["accountId"] });

    // The form refuses less than ₦1,000.
    expect(payoutRequestSchema.safeParse({ accountId: account.id, amount: "999" }).success).toBe(false);
    expect(payoutRequestSchema.parse({ accountId: account.id, amount: "1000" })).toEqual({ accountId: account.id, amountMinor: 100_000 });

    // Someone else can't cancel the organizer's payout.
    const payout = await request(account.id);
    expect((await errorOf(cancelPayout(db, actor.id, other.id, payout.id)))?.code).toBe("CONFLICT");
  });
});

describe("payout accounts", () => {
  function deps(overrides: Partial<AccountDeps["banks"]> = {}) {
    const sent: EmailMessage[] = [];
    // Like Paystack: an opaque code, the same one for an account it already knows.
    const recipients = new Map<string, string>();
    const banks: AccountDeps["banks"] = {
      listBanks: async () => [
        { name: "Access Bank", code: "044" },
        { name: "Guaranty Trust Bank", code: "058" },
      ],
      resolveAccount: async (accountNumber) => ({ accountName: `ADA OBI ${accountNumber.slice(-2)}` }),
      createRecipient: async ({ accountNumber }) => {
        const recipientCode = recipients.get(accountNumber) ?? `RCP_${crypto.randomUUID()}`;
        recipients.set(accountNumber, recipientCode);
        return { recipientCode };
      },
      ...overrides,
    };
    return { sent, value: { banks, send: async (m: EmailMessage) => void sent.push(m), appUrl: "https://cronticket.test" } satisfies AccountDeps };
  }

  it("stores the bank's name for the account and only its last four digits, and emails the organizer", async () => {
    const organizer = await createOrganizer(db);
    const actor = await createUser(db);
    const d = deps();
    const unique = String(Date.now()).slice(-8);
    await addPayoutAccount(db, d.value, actor, organizer.id, { bankCode: "058", accountNumber: `01${unique}` });
    await addPayoutAccount(db, d.value, actor, organizer.id, { bankCode: "044", accountNumber: `02${unique}` });

    const accounts = await db.select().from(payoutAccounts).where(eq(payoutAccounts.organizerId, organizer.id));
    expect(accounts.map((a) => [a.bankName, a.accountLast4, a.isDefault]).sort()).toEqual([
      ["Access Bank", unique.slice(-4), false],
      ["Guaranty Trust Bank", unique.slice(-4), true],
    ]);
    expect(JSON.stringify(accounts)).not.toContain(`01${unique}`);
    expect(d.sent.map((m) => m.to)).toEqual([actor.email, actor.email]);
    expect(d.sent[0].text).toContain("24 hours");

    // Same account again, an unknown bank, and an account the bank doesn't recognise.
    expect(await errorOf(addPayoutAccount(db, d.value, actor, organizer.id, { bankCode: "058", accountNumber: `01${unique}` }))).toEqual({ code: "VALIDATION_ERROR", fields: ["accountNumber"] });
    expect(await errorOf(addPayoutAccount(db, d.value, actor, organizer.id, { bankCode: "999", accountNumber: `03${unique}` }))).toEqual({ code: "VALIDATION_ERROR", fields: ["bankCode"] });
    const unknown = deps({ resolveAccount: async () => Promise.reject(new AppError("UPSTREAM", "no")) });
    expect(await errorOf(addPayoutAccount(db, unknown.value, actor, organizer.id, { bankCode: "058", accountNumber: `04${unique}` }))).toEqual({ code: "VALIDATION_ERROR", fields: ["accountNumber"] });

    // Another organizer can't link the same account.
    const other = await createOrganizer(db);
    expect(await errorOf(addPayoutAccount(db, d.value, actor, other.id, { bankCode: "058", accountNumber: `01${unique}` }))).toEqual({ code: "VALIDATION_ERROR", fields: ["accountNumber"] });

    // Switching the default, and removing it hands the default to the other account.
    const access = accounts.find((a) => a.bankName === "Access Bank")!;
    const gtb = accounts.find((a) => a.bankName === "Guaranty Trust Bank")!;
    await setDefaultAccount(db, organizer.id, access.id);
    await removeAccount(db, actor.id, organizer.id, access.id);
    const left = await db.select().from(payoutAccounts).where(eq(payoutAccounts.organizerId, organizer.id));
    expect(left.map((a) => [a.id, a.isDefault])).toEqual([[gtb.id, true]]);
    expect((await errorOf(setDefaultAccount(db, other.id, gtb.id)))?.code).toBe("NOT_FOUND");
  });

  it("keeps an account that has payouts, and caps how many an organizer can add", async () => {
    const { event, organizer } = await createEvent(db);
    await sell(event.id, { units: 1, priceMinor: 1_000_000, paidAt: new Date("2027-03-01T10:00:00Z") });
    const now = new Date("2027-03-03T12:00:00Z");
    await releaseSettlements(db, now);
    const actor = await verifiedActor();
    const account = await payableOrganizer(organizer.id, now);
    await requestPayout(db, actor, organizer.id, { accountId: account.id, amountMinor: 500_000 }, now);
    expect((await errorOf(removeAccount(db, actor.id, organizer.id, account.id)))?.code).toBe("CONFLICT");

    const d = deps();
    for (let i = 1; i < MAX_ACCOUNTS; i++) await addPayoutAccount(db, d.value, actor, organizer.id, { bankCode: "044", accountNumber: `${i}${String(Date.now()).slice(-9)}` });
    expect((await errorOf(addPayoutAccount(db, d.value, actor, organizer.id, { bankCode: "044", accountNumber: "9999999999" })))?.code).toBe("CONFLICT");
  });
});
