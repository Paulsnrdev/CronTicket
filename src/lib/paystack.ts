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
};

const envelope = <T extends z.ZodType>(data: T) => z.object({ status: z.boolean(), message: z.string(), data });

const initializeResponse = envelope(z.object({ authorization_url: z.url(), reference: z.string() }));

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

export function createPaystack(secretKey: string): Paystack {
  async function call<T extends z.ZodType>(path: string, schema: T, init?: RequestInit): Promise<z.infer<T>> {
    let response: Response;
    try {
      response = await fetch(`https://api.paystack.co${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${secretKey}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      logger.error("Paystack request failed", { path, error: String(error) });
      throw new AppError("UPSTREAM", "We couldn't reach the payment provider. Please try again.");
    }

    const body: unknown = await response.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!response.ok || !parsed.success) {
      // Paystack's message says what was wrong with the request; never log the key or card data.
      const message = (body as { message?: unknown } | null)?.message;
      logger.error("Paystack returned an error", { path, status: response.status, message: String(message) });
      throw new AppError("UPSTREAM", "The payment provider couldn't process this. Please try again.");
    }
    return parsed.data;
  }

  return {
    async initialize(input) {
      const { data } = await call("/transaction/initialize", initializeResponse, {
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
      const { data } = await call(`/transaction/verify/${encodeURIComponent(reference)}`, verifyResponse);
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
  };
}
