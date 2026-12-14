import { createHmac, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";

// The only place the app talks to Paystack's API. Callers receive this as a dependency, so tests
// pass a fake and nothing in the test suite can reach Paystack.

export type InitializeInput = {
  email: string;
  amountMinor: number;
  currency: string;
  reference: string;
  callbackUrl: string;
  metadata: Record<string, string>;
};

export type VerifiedTransaction = {
  id: number;
  reference: string;
  // "success" is the only status that means paid; others include failed, abandoned, ongoing.
  status: string;
  amountMinor: number;
  currency: string;
  channel: string | null;
  feesMinor: number | null;
  paidAt: Date | null;
};

export type Paystack = {
  initialize(input: InitializeInput): Promise<{ authorizationUrl: string }>;
  verify(reference: string): Promise<VerifiedTransaction>;
  // Refunds the whole transaction, or `amountMinor` of it. Paystack confirms later with
  // refund.processed / refund.failed.
  refund(reference: string, amountMinor?: number): Promise<{ providerRefundId: string | null }>;
};

// Paystack signs each webhook with HMAC-SHA512 of the raw body, keyed with the secret key, in
// x-paystack-signature. The body must be the exact bytes received, not re-serialized JSON.
export function webhookSignatureValid(rawBody: string, signature: string | null, secretKey: string): boolean {
  if (!signature) return false;
  const expected = Buffer.from(createHmac("sha512", secretKey).update(rawBody).digest("hex"));
  const given = Buffer.from(signature.trim().toLowerCase());
  return expected.length === given.length && timingSafeEqual(expected, given);
}

const envelope = <T extends z.ZodType>(data: T) => z.object({ status: z.boolean(), message: z.string(), data });

const initializeResponse = envelope(z.object({ authorization_url: z.url(), reference: z.string() }));

// Only the id is used; the rest of the refund object isn't relied on.
const refundResponse = envelope(z.object({ id: z.union([z.number(), z.string()]).nullish() }));

const verifyResponse = envelope(
  z.object({
    id: z.number(),
    reference: z.string(),
    status: z.string(),
    amount: z.number().int(),
    currency: z.string(),
    channel: z.string().nullish(),
    fees: z.number().nullish(),
    paid_at: z.string().nullish(),
  }),
);

async function call<T extends z.ZodType>(secretKey: string, path: string, schema: T, init?: RequestInit): Promise<z.infer<T>> {
  // Query strings can carry account numbers, so only the path is ever logged.
  const endpoint = path.split("?")[0];
  let response: Response;
  try {
    response = await fetch(`https://api.paystack.co${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${secretKey}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    logger.error("Paystack request failed", { path: endpoint, error: String(error) });
    throw new AppError("UPSTREAM", "We couldn't reach the payment provider. Please try again.");
  }

  const body: unknown = await response.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!response.ok || !parsed.success) {
    // Paystack's message says what was wrong with the request; never log the key or card data.
    const message = (body as { message?: unknown } | null)?.message;
    logger.error("Paystack returned an error", { path: endpoint, status: response.status, message: String(message) });
    throw new AppError("UPSTREAM", "The payment provider couldn't process this. Please try again.");
  }
  return parsed.data;
}

export function createPaystack(secretKey: string): Paystack {
  return {
    async initialize(input) {
      const { data } = await call(secretKey, "/transaction/initialize", initializeResponse, {
        method: "POST",
        body: JSON.stringify({
          email: input.email,
          amount: input.amountMinor,
          currency: input.currency,
          reference: input.reference,
          callback_url: input.callbackUrl,
          metadata: input.metadata,
        }),
      });
      return { authorizationUrl: data.authorization_url };
    },

    async verify(reference) {
      const { data } = await call(secretKey, `/transaction/verify/${encodeURIComponent(reference)}`, verifyResponse);
      return {
        id: data.id,
        reference: data.reference,
        status: data.status,
        amountMinor: data.amount,
        currency: data.currency,
        channel: data.channel ?? null,
        feesMinor: data.fees ?? null,
        paidAt: data.paid_at ? new Date(data.paid_at) : null,
      };
    },

    async refund(reference, amountMinor) {
      const { data } = await call(secretKey, "/refund", refundResponse, {
        method: "POST",
        body: JSON.stringify({ transaction: reference, ...(amountMinor === undefined ? {} : { amount: amountMinor }) }),
      });
      return { providerRefundId: data.id == null ? null : String(data.id) };
    },
  };
}

// Bank accounts for organizer payouts. Separate from checkout's client so its fakes stay small.
export type Bank = { name: string; code: string };

export type PaystackBanks = {
  // Nigerian banks that can receive transfers.
  listBanks(): Promise<Bank[]>;
  // The name the bank holds for the account; throws if the bank doesn't recognise it.
  resolveAccount(accountNumber: string, bankCode: string): Promise<{ accountName: string }>;
  // Paystack returns the existing recipient for an account it already knows, so retrying is safe.
  createRecipient(input: { name: string; accountNumber: string; bankCode: string }): Promise<{ recipientCode: string }>;
};

const banksResponse = envelope(
  z.array(z.object({ name: z.string(), code: z.string(), active: z.boolean().nullish(), supports_transfer: z.boolean().nullish(), is_deleted: z.boolean().nullish() })),
);
const resolveResponse = envelope(z.object({ account_name: z.string().min(1) }));
const recipientResponse = envelope(z.object({ recipient_code: z.string().min(1) }));

export function createPaystackBanks(secretKey: string): PaystackBanks {
  return {
    async listBanks() {
      const { data } = await call(secretKey, "/bank?country=nigeria&currency=NGN&type=nuban&perPage=200", banksResponse);
      return data
        .filter((bank) => bank.active !== false && bank.supports_transfer !== false && bank.is_deleted !== true)
        .map((bank) => ({ name: bank.name, code: bank.code }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },

    async resolveAccount(accountNumber, bankCode) {
      const query = new URLSearchParams({ account_number: accountNumber, bank_code: bankCode });
      const { data } = await call(secretKey, `/bank/resolve?${query}`, resolveResponse);
      return { accountName: data.account_name };
    },

    async createRecipient(input) {
      const { data } = await call(secretKey, "/transferrecipient", recipientResponse, {
        method: "POST",
        body: JSON.stringify({ type: "nuban", name: input.name, account_number: input.accountNumber, bank_code: input.bankCode, currency: "NGN" }),
      });
      return { recipientCode: data.recipient_code };
    },
  };
}

// Transfers out of the CronTicket Paystack balance, for organizer payouts.
export type TransferStatus = "pending" | "success" | "failed" | "otp" | "abandoned" | "reversed" | "blocked" | "rejected" | "received";

export type PaystackTransfers = {
  // Starts a transfer. The reference makes it idempotent: Paystack won't send the same one twice.
  send(input: { reference: string; amountMinor: number; recipientCode: string; reason: string }): Promise<{ transferCode: string; status: string }>;
  // Paystack's own record of a transfer, the only status the app acts on.
  verify(reference: string): Promise<{ transferCode: string; status: string; message: string | null }>;
};

const transferResponse = envelope(z.object({ transfer_code: z.string(), status: z.string() }));
const transferVerifyResponse = envelope(
  z.object({ transfer_code: z.string(), status: z.string(), gateway_response: z.string().nullish(), failures: z.unknown().nullish() }),
);

export function createPaystackTransfers(secretKey: string): PaystackTransfers {
  return {
    async send(input) {
      const { data } = await call(secretKey, "/transfer", transferResponse, {
        method: "POST",
        body: JSON.stringify({
          source: "balance",
          amount: input.amountMinor,
          recipient: input.recipientCode,
          reference: input.reference,
          reason: input.reason,
          currency: "NGN",
        }),
      });
      return { transferCode: data.transfer_code, status: data.status };
    },

    async verify(reference) {
      const { data } = await call(secretKey, `/transfer/verify/${encodeURIComponent(reference)}`, transferVerifyResponse);
      return { transferCode: data.transfer_code, status: data.status, message: data.gateway_response ?? null };
    },
  };
}
