import "server-only";

import { cacheLife } from "next/cache";

import { env } from "@/lib/env";
import { createPaystackBanks } from "@/lib/paystack";

// Paystack's list of Nigerian banks that take transfers. Public and slow to change, so it's cached
// for a day rather than fetched on every visit.
export async function getBanks() {
  "use cache";
  cacheLife("days");
  return createPaystackBanks(env().PAYSTACK_SECRET_KEY).listBanks();
}
