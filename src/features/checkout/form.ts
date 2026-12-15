import { z } from "zod";

import { fail, ok, type Result } from "@/lib/result";

import { checkoutSchema, type CheckoutInput } from "./schemas";

const field = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
};

// Reads the checkout form for both checkouts (the site's and the embed's). `values` is what was
// typed, handed back on failure because React resets a form after its action runs.
export function readCheckoutForm(formData: FormData): { values: Record<string, string>; input: Result<CheckoutInput> } {
  const raw = {
    reservationId: field(formData, "reservationId"),
    buyerName: field(formData, "buyerName"),
    buyerEmail: field(formData, "buyerEmail"),
    buyerPhone: field(formData, "buyerPhone"),
    promoCode: field(formData, "promoCode"),
  };
  const values = Object.fromEntries(Object.entries(raw).filter((entry): entry is [string, string] => entry[1] !== undefined));
  const parsed = checkoutSchema.safeParse(raw);
  return {
    values,
    input: parsed.success
      ? ok(parsed.data)
      : fail("VALIDATION_ERROR", "Some fields need attention.", z.flattenError(parsed.error).fieldErrors),
  };
}
