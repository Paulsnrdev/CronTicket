import { z } from "zod";

// Shared by the registration form (client) and the server action.
export const organizerRegistrationSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Enter at least 2 characters.")
    .max(80, "Keep it under 80 characters."),
  businessName: z.string().trim().max(120, "Keep it under 120 characters."),
  email: z.email("Enter a valid email address.").trim(),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9][0-9 ]{9,15}$/, "Enter a valid phone number, e.g. +234 801 234 5678."),
  description: z.string().trim().max(1000, "Keep it under 1,000 characters."),
});

export type OrganizerRegistrationInput = z.infer<typeof organizerRegistrationSchema>;
