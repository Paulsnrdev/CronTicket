import { AppError } from "@/lib/errors";
import type { InitializeInput, Paystack, PaystackTransfers, VerifiedTransaction } from "@/lib/paystack";

// Stands in for Paystack: records what would have been sent, and answers `verify` with whatever
// the test sets for that reference. Nothing in the test suite reaches the real API.
export function fakePaystack() {
  const fake = {
    initialized: [] as InitializeInput[],
    refunded: [] as string[],
    refundAmounts: [] as (number | undefined)[],
    // Makes the next refund request fail like a timeout.
    failRefund: false,
    transactions: new Map<string, Partial<VerifiedTransaction>>(),
    // Makes the next initialize fail like a timeout.
    failInitialize: false,

    async initialize(input: InitializeInput) {
      if (fake.failInitialize) throw new AppError("UPSTREAM", "Paystack unreachable");
      fake.initialized.push(input);
      return { authorizationUrl: `https://checkout.paystack.com/${input.reference}` };
    },
    async verify(reference: string): Promise<VerifiedTransaction> {
      return {
        id: 4_200_001,
        reference,
        status: "abandoned",
        amountMinor: 0,
        currency: "NGN",
        channel: "card",
        feesMinor: 0,
        paidAt: null,
        ...fake.transactions.get(reference),
      };
    },
    async refund(reference: string, amountMinor?: number): Promise<{ providerRefundId: string | null }> {
      if (fake.failRefund) throw new AppError("UPSTREAM", "Paystack unreachable");
      fake.refunded.push(reference);
      fake.refundAmounts.push(amountMinor);
      return { providerRefundId: `rf_${reference}` };
    },
    // As if the buyer paid `amountMinor` for this attempt.
    pay(reference: string, amountMinor: number, fees = 20_000) {
      fake.transactions.set(reference, { status: "success", amountMinor, feesMinor: fees, paidAt: new Date() });
    },
  } satisfies Paystack & Record<string, unknown>;
  return fake;
}

// Paystack transfers: `send` answers with `sendStatus` (or throws when `failSend` is set), and
// `verify` with whatever the test set for that reference, failing for one Paystack never saw.
export function fakeTransfers() {
  const fake = {
    sent: [] as { reference: string; amountMinor: number; recipientCode: string }[],
    sendStatus: "success" as string,
    failSend: false,
    statuses: new Map<string, { status: string; message?: string }>(),

    async send(input: { reference: string; amountMinor: number; recipientCode: string; reason: string }): Promise<{ transferCode: string; status: string }> {
      if (fake.failSend) throw new AppError("UPSTREAM", "Paystack unreachable");
      fake.sent.push({ reference: input.reference, amountMinor: input.amountMinor, recipientCode: input.recipientCode });
      return { transferCode: `TRF_${input.reference.slice(-6)}`, status: fake.sendStatus };
    },
    async verify(reference: string): Promise<{ transferCode: string; status: string; message: string | null }> {
      const answer = fake.statuses.get(reference);
      if (!answer) throw new AppError("UPSTREAM", "Transfer not found");
      return { transferCode: `TRF_${reference.slice(-6)}`, status: answer.status, message: answer.message ?? null };
    },
  } satisfies PaystackTransfers & Record<string, unknown>;
  return fake;
}
