import { z } from "zod";

export const startTransferSchema = z.object({
  ticketId: z.uuid(),
  toEmail: z.email("Enter a valid email address.").max(254),
});

// 32 random bytes in base64url.
export const transferTokenSchema = z.string().regex(/^[\w-]{43}$/);
