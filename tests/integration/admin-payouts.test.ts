import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { auditLogs, ledgerEntries, notifications, organizerProfiles, payoutAccounts, payouts } from "@/db/schema";
import { approvePayout, rejectPayout, sendPayout, settleTransfer, transferReference } from "@/features/admin/payouts";
import { handlePaystackEvent } from "@/features/payments/webhook";
import type { EmailMessage } from "@/lib/email/templates";
import { AppError } from "@/lib/errors";

import { createOrganizer, createUser } from "../helpers/factories";
import { fakePaystack, fakeTransfers } from "../helpers/fake-paystack";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
let adminId: string;
const now = new Date("2027-03-08T10:00:00Z");

beforeAll(async () => {
  ({ db } = await createTestDb());
  adminId = (await createUser(db)).id;
});

function services() {
  const transfers = fakeTransfers();
  const sent: EmailMessage[] = [];
  return { transfers, sent, deps: { transfers, send: async (message: EmailMessage) => void sent.push(message), appUrl: "https://cronticket.test" } };
}

// A verified organizer's ₦20,000 request, posted to the ledger as requestPayout does.
async function requested(amountMinor = 2_000_000) {
  const organizer = await createOrganizer(db);
  await db.update(organizerProfiles).set({ verificationStatus: "verified" }).where(eq(organizerProfiles.id, organizer.id));
  const [account] = await db
    .insert(payoutAccounts)
    .values({ organizerId: organizer.id, bankCode: "058", bankName: "Guaranty Trust Bank", accountName: "LAGOS LIVE LTD", accountLast4: "1234", paystackRecipientCode: `RCP_${crypto.randomUUID()}`, isDefault: true })
    .returning();
  const [payout] = await db
    .insert(payouts)
    .values({ organizerId: organizer.id, payoutAccountId: account.id, amountMinor, currency: "NGN", reference: `PO-${crypto.randomUUID().slice(0, 10)}` })
    .returning();
  const base = { organizerId: organizer.id, type: "payout" as const, currency: "NGN", payoutId: payout.id };
  await db.insert(ledgerEntries).values([
    { ...base, bucket: "available", amountMinor: -amountMinor },
    { ...base, bucket: "paid_out", amountMinor },
  ]);
  return { organizer, account, payout };
}

async function approved(amountMinor?: number) {
  const setup = await requested(amountMinor);
  await approvePayout(db, adminId, setup.payout.id, now);
  return setup;
}

const row = async (id: string) => (await db.select().from(payouts).where(eq(payouts.id, id)))[0];

// The payout's net effect on each bucket: a reversed payout nets to zero.
async function net(payoutId: string) {
  const entries = await db.select().from(ledgerEntries).where(eq(ledgerEntries.payoutId, payoutId));
  const sum = (bucket: string) => entries.filter((e) => e.bucket === bucket).reduce((total, e) => total + e.amountMinor, 0);
  return { available: sum("available"), paidOut: sum("paid_out"), entries: entries.length };
}

const actions = async (payoutId: string) =>
  (await db.select({ action: auditLogs.action }).from(auditLogs).where(eq(auditLogs.targetId, payoutId))).map((a) => a.action).sort();

async function expectError(promise: Promise<unknown>, code: string) {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

describe("approving a payout", () => {
  it("approves a request once, and only for a verified organizer", async () => {
    const { payout } = await requested();
    await approvePayout(db, adminId, payout.id, now);
    expect(await row(payout.id)).toMatchObject({ status: "approved", reviewedBy: adminId, reviewedAt: now });
    await expectError(approvePayout(db, adminId, payout.id, now), "CONFLICT");

    const other = await requested();
    await db.update(organizerProfiles).set({ verificationStatus: "rejected" }).where(eq(organizerProfiles.id, other.organizer.id));
    await expectError(approvePayout(db, adminId, other.payout.id, now), "CONFLICT");
    expect((await row(other.payout.id)).status).toBe("requested");
  });
});

describe("sending a payout", () => {
  it("pays it: the transfer goes to the account's recipient, the organizer is told, and it can't be sent twice", async () => {
    const { payout, account, organizer } = await approved();
    const s = services();

    expect(await sendPayout(db, s.deps, adminId, payout.id, now)).toBe("paid");
    expect(s.transfers.sent).toEqual([{ reference: `ct-payout-${payout.id}`, amountMinor: 2_000_000, recipientCode: account.paystackRecipientCode }]);
    // Paystack's rule: lowercase letters, digits, - and _, at least 16 long.
    expect(transferReference(payout.id)).toMatch(/^[a-z0-9_-]{16,}$/);
    expect(await row(payout.id)).toMatchObject({ status: "paid", paidAt: now, paystackTransferCode: expect.stringMatching(/^TRF_/) });
    expect(await net(payout.id)).toEqual({ available: -2_000_000, paidOut: 2_000_000, entries: 2 });

    expect(s.sent).toMatchObject([{ to: organizer.email, subject: "Your ₦20,000 payout is on its way" }]);
    const [notice] = await db.select().from(notifications).where(eq(notifications.userId, organizer.userId));
    expect(notice).toMatchObject({ type: "payout_update", link: "/organizer/wallet" });

    await expectError(sendPayout(db, s.deps, adminId, payout.id, now), "CONFLICT");
    expect(s.transfers.sent).toHaveLength(1);
    expect(await actions(payout.id)).toEqual(["payout.approved", "payout.paid", "payout.sent"]);
  });

  it("puts it back to approved when Paystack never got it, and a retry uses the same reference", async () => {
    const { payout } = await approved();
    const s = services();
    s.transfers.failSend = true;

    await expectError(sendPayout(db, s.deps, adminId, payout.id, now), "UPSTREAM");
    expect((await row(payout.id)).status).toBe("approved");
    expect(await actions(payout.id)).toContain("payout.send_failed");

    s.transfers.failSend = false;
    expect(await sendPayout(db, s.deps, adminId, payout.id, now)).toBe("paid");
    expect(s.transfers.sent.map((t) => t.reference)).toEqual([transferReference(payout.id)]);
  });

  it("takes Paystack's word when the send failed on our side but the transfer exists", async () => {
    const { payout } = await approved();
    const s = services();
    s.transfers.failSend = true;
    s.transfers.statuses.set(transferReference(payout.id), { status: "success" });

    expect(await sendPayout(db, s.deps, adminId, payout.id, now)).toBe("paid");
    expect(s.sent).toHaveLength(1);
  });

  it("returns the money when Paystack refuses the transfer", async () => {
    const { payout, organizer } = await approved();
    const s = services();
    s.transfers.sendStatus = "failed";

    expect(await sendPayout(db, s.deps, adminId, payout.id, now)).toBe("failed");
    expect(await row(payout.id)).toMatchObject({ status: "failed", failureReason: "The bank transfer didn't go through." });
    expect(await net(payout.id)).toEqual({ available: 0, paidOut: 0, entries: 4 });
    expect(s.sent).toMatchObject([{ to: organizer.email, subject: "Your ₦20,000 payout didn't go through" }]);
  });

  it("waits while a transfer is pending or held for an OTP", async () => {
    const pending = await approved();
    const s = services();
    s.transfers.sendStatus = "pending";
    expect(await sendPayout(db, s.deps, adminId, pending.payout.id, now)).toBe("processing");
    expect(await row(pending.payout.id)).toMatchObject({ status: "processing", failureReason: null });

    const held = await approved();
    s.transfers.sendStatus = "otp";
    expect(await sendPayout(db, s.deps, adminId, held.payout.id, now)).toBe("processing");
    expect((await row(held.payout.id)).failureReason).toContain("OTP");
    expect(s.sent).toHaveLength(0);
  });
});

describe("settling a transfer", () => {
  it("marks it paid, then returns the money exactly once if the bank reverses it", async () => {
    const { payout } = await approved();
    const s = services();
    s.transfers.sendStatus = "pending";
    await sendPayout(db, s.deps, adminId, payout.id, now);
    const reference = transferReference(payout.id);

    s.transfers.statuses.set(reference, { status: "success" });
    expect(await settleTransfer(db, s.deps, reference, now)).toBe("paid");
    expect(await settleTransfer(db, s.deps, reference, now)).toBe("paid");
    expect(s.sent).toHaveLength(1);

    s.transfers.statuses.set(reference, { status: "reversed", message: "Account closed" });
    expect(await settleTransfer(db, s.deps, reference, now)).toBe("failed");
    expect(await settleTransfer(db, s.deps, reference, now)).toBe("failed");
    expect(await row(payout.id)).toMatchObject({ status: "failed", failureReason: "Account closed" });
    expect(await net(payout.id)).toEqual({ available: 0, paidOut: 0, entries: 4 });
    expect(s.sent.map((m) => m.subject)).toEqual(["Your ₦20,000 payout is on its way", "Your ₦20,000 payout didn't go through"]);
  });

  it("ignores references that aren't payouts", async () => {
    const s = services();
    expect(await settleTransfer(db, s.deps, "CT-abc123", now)).toBeNull();
    expect(await settleTransfer(db, s.deps, "ct-payout-not-a-uuid", now)).toBeNull();
    expect(await settleTransfer(db, s.deps, transferReference(crypto.randomUUID()), now)).toBeNull();
  });

  it("settles from Paystack's webhook, checking the status with Paystack", async () => {
    const { payout } = await approved();
    const s = services();
    s.transfers.sendStatus = "pending";
    await sendPayout(db, s.deps, adminId, payout.id, now);
    const reference = transferReference(payout.id);
    const deps = { paystack: fakePaystack(), convertHold: async () => {}, orderPaid: () => {}, payouts: s.deps };

    // The event says success; Paystack still says pending, so nothing changes yet.
    s.transfers.statuses.set(reference, { status: "pending" });
    await handlePaystackEvent(db, deps, { event: "transfer.success", data: { id: 1, reference, status: "success" } }, now);
    expect((await row(payout.id)).status).toBe("processing");

    s.transfers.statuses.set(reference, { status: "success" });
    await handlePaystackEvent(db, deps, { event: "transfer.success", data: { id: 2, reference, status: "success" } }, now);
    expect((await row(payout.id)).status).toBe("paid");
  });
});

describe("rejecting a payout", () => {
  it("returns the money and tells the organizer why, but not once it's been sent", async () => {
    const { payout, organizer } = await requested();
    const s = services();
    await rejectPayout(db, s.deps, adminId, payout.id, "The account name doesn't match the business.", now);
    expect(await row(payout.id)).toMatchObject({ status: "rejected", failureReason: "The account name doesn't match the business.", reviewedBy: adminId });
    expect(await net(payout.id)).toEqual({ available: 0, paidOut: 0, entries: 4 });
    expect(s.sent).toMatchObject([{ to: organizer.email, subject: "Your ₦20,000 payout wasn't approved" }]);
    await expectError(rejectPayout(db, s.deps, adminId, payout.id, "Again, twice over.", now), "CONFLICT");

    const sending = await approved();
    s.transfers.sendStatus = "pending";
    await sendPayout(db, s.deps, adminId, sending.payout.id, now);
    await expectError(rejectPayout(db, s.deps, adminId, sending.payout.id, "Too late to stop it.", now), "CONFLICT");
    const reversals = await db.select().from(ledgerEntries).where(and(eq(ledgerEntries.payoutId, sending.payout.id), eq(ledgerEntries.type, "payout_reversal")));
    expect(reversals).toHaveLength(0);
  });
});
