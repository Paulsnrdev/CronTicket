import "server-only";

import { convertHold, releaseHold } from "@/features/reservations/inventory";
import { env } from "@/lib/env";
import { createPaystack } from "@/lib/paystack";
import { getRedis } from "@/lib/redis";

// The real services behind fulfilment; tests pass fakes instead.
export function paymentDeps() {
  return {
    paystack: createPaystack(env().PAYSTACK_SECRET_KEY),
    convertHold: (eventId: string, holdId: string, items: { tierId: string; quantity: number }[]) =>
      convertHold(getRedis(), eventId, holdId, items),
    releaseHold: async (eventId: string, holdId: string) => {
      await releaseHold(getRedis(), eventId, holdId);
    },
  };
}
