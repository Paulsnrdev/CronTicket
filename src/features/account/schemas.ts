import { z } from "zod";

import { phoneSchema } from "@/features/checkout/schemas";

export const profileSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name.").max(100),
  // Optional: an empty field clears it.
  phone: z.union([z.literal("").transform(() => null), phoneSchema]),
});

// Checkboxes: present means on.
export const preferencesSchema = z.object({
  reminders: z.boolean(),
  marketing: z.boolean(),
  inApp: z.boolean(),
});
