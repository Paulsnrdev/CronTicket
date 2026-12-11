import { z } from "zod";

// ₦1,000 (decided 2026-12-11): Paystack's transfer fee stays a small share of each payout.
export const MIN_PAYOUT_MINOR = 100_000;

export const accountSchema = z.object({
  bankCode: z.string().trim().regex(/^[A-Za-z0-9]{2,12}$/, "Choose your bank."),
  // NUBAN: every Nigerian bank account number is 10 digits.
  accountNumber: z.string().trim().regex(/^\d{10}$/, "Enter the 10-digit account number."),
});

export type AccountInput = z.input<typeof accountSchema>;

export const payoutRequestSchema = z
  .object({
  accountId: z.uuid("Choose an account."),
  amount: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter an amount in naira, e.g. 50000.")
    .transform((naira) => Math.round(Number(naira) * 100))
    .pipe(z.number().min(MIN_PAYOUT_MINOR, `The minimum payout is ₦${(MIN_PAYOUT_MINOR / 100).toLocaleString("en-NG")}.`).max(10_000_000_000, "That amount is too high.")),
  })
  // The form's naira, as kobo from here on.
  .transform(({ accountId, amount }) => ({ accountId, amountMinor: amount }));

export type PayoutRequestInput = z.input<typeof payoutRequestSchema>;
export type PayoutRequest = z.output<typeof payoutRequestSchema>;
