import { z } from "zod";

// The two halves of a guest order link (/orders/<reference>?key=<key>), checked before any query.
export const orderLinkSchema = z.object({
  reference: z.string().regex(/^CT-[2-9A-Z]{8}$/),
  // An HMAC-SHA256 in base64url: 43 characters.
  key: z.string().regex(/^[\w-]{43}$/),
});
