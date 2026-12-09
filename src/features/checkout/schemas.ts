import { z } from "zod";

export const promoCodeSchema = z.string().trim().toUpperCase().max(32);

export const checkoutSchema = z.object({
  reservationId: z.uuid(),
  buyerName: z.string().trim().min(2, "Enter your full name.").max(100),
  buyerEmail: z.email("Enter a valid email address.").trim().toLowerCase().max(254),
  // Nigerian numbers mostly, but foreign buyers too: digits with the usual separators.
  buyerPhone: z
    .string()
    .trim()
    .regex(/^\+?[0-9][0-9 ()-]{6,19}$/, "Enter a valid phone number."),
  promoCode: promoCodeSchema.optional(),
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;
