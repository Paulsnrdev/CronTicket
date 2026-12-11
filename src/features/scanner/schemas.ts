import { z } from "zod";

export const inviteScannerSchema = z.object({
  email: z.email("Enter a valid email address.").max(254),
});

export type InviteScannerInput = z.input<typeof inviteScannerSchema>;

// 32 random bytes in base64url.
export const inviteTokenSchema = z.string().regex(/^[\w-]{43}$/);
