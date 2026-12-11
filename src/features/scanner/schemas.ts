import { z } from "zod";

export const inviteScannerSchema = z.object({
  email: z.email("Enter a valid email address.").max(254),
});

export type InviteScannerInput = z.input<typeof inviteScannerSchema>;

// 32 random bytes in base64url.
export const inviteTokenSchema = z.string().regex(/^[\w-]{43}$/);

// One scan from the scanner page: what the camera read, or what was typed in.
export const scanSchema = z.discriminatedUnion("method", [
  z.object({ eventId: z.uuid(), method: z.literal("qr"), token: z.string().trim().min(1).max(200) }),
  z.object({ eventId: z.uuid(), method: z.literal("manual"), code: z.string().trim().min(1, "Enter the ticket code.").max(40) }),
]);
