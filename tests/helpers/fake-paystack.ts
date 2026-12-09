import { AppError } from "@/lib/errors";
import type { InitializeInput, Paystack, VerifiedTransaction } from "@/lib/paystack";

// Stands in for Paystack: records what would have been sent, and answers `verify` with whatever
// the test sets for that reference. Nothing in the test suite reaches the real API.
export function fakePaystack() {
  const fake = {
    initialized: [] as InitializeInput[],
    refunded: [] as string[],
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
    async refund(reference: string) {
      fake.refunded.push(reference);
      return { providerRefundId: `rf_${reference}` };
    },
    // As if the buyer paid `amountMinor` for this attempt.
    pay(reference: string, amountMinor: number, fees = 20_000) {
      fake.transactions.set(reference, { status: "success", amountMinor, feesMinor: fees, paidAt: new Date() });
    },
  } satisfies Paystack & Record<string, unknown>;
  return fake;
}
