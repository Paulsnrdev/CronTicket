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

// Documents an organizer can send for verification. A government ID is always needed; a business
// registration and a proof of address help, but many organizers aren't registered businesses.
export const DOCUMENT_KINDS = {
  government_id: {
    label: "Government ID",
    hint: "NIN slip, driver's licence, international passport or voter's card, with your name and photo.",
    required: true,
  },
  cac_certificate: { label: "CAC certificate", hint: "If you sell as a registered business.", required: false },
  utility_bill: { label: "Proof of address", hint: "A utility bill or bank statement from the last 3 months.", required: false },
} as const;

export type DocumentKind = keyof typeof DOCUMENT_KINDS;

export const documentKindSchema = z.enum(["government_id", "cac_certificate", "utility_bill"]);

export const verificationSubmitSchema = z
  .array(z.object({ kind: documentKindSchema, publicId: z.string().min(1).max(255) }))
  .min(1)
  .max(3)
  .refine((documents) => new Set(documents.map((d) => d.kind)).size === documents.length, "Send each document once.")
  .refine((documents) => documents.some((d) => d.kind === "government_id"), "Add a government ID.");

export type SubmittedDocument = z.infer<typeof verificationSubmitSchema>[number];
