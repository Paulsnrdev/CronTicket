import { z } from "zod";

// Validated in the server action (the homepage form relies on the browser's email check).
export const newsletterSchema = z.object({
  email: z.email("Enter a valid email address.").trim().max(254),
});

