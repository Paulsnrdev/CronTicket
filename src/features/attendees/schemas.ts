import { z } from "zod";

// "valid": every ticket that gets someone in; "waiting": valid and not yet scanned;
// "void": cancelled or refunded.
export const ATTENDEE_SHOW = ["valid", "checked_in", "waiting", "void"] as const;
export const ATTENDEE_KIND = ["all", "paid", "complimentary"] as const;

// The list's filters from the URL. Anything unreadable falls back to the default rather than
// erroring, since these come from links people edit and share.
export const attendeeFiltersSchema = z.object({
  q: z.string().trim().max(100).catch(""),
  tier: z.uuid().optional().catch(undefined),
  show: z.enum(ATTENDEE_SHOW).catch("valid"),
  kind: z.enum(ATTENDEE_KIND).catch("all"),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});

export type AttendeeFilters = z.output<typeof attendeeFiltersSchema>;

// Search params arrive as string | string[] | undefined; only the first value counts.
export function readAttendeeFilters(params: Record<string, string | string[] | undefined>): AttendeeFilters {
  const first = (key: string) => {
    const value = params[key];
    return Array.isArray(value) ? value[0] : value;
  };
  return attendeeFiltersSchema.parse({ q: first("q") ?? "", tier: first("tier"), show: first("show"), kind: first("kind"), page: first("page") });
}

export const complimentarySchema = z.object({
  tierId: z.uuid("Choose a ticket type."),
  quantity: z.string().trim().regex(/^\d+$/, "Enter a whole number.").transform(Number).pipe(z.number().min(1, "At least 1.").max(20, "Up to 20 at a time.")),
  name: z.string().trim().min(2, "Enter their name.").max(100, "Keep it under 100 characters."),
  email: z.email("Enter a valid email address.").trim().toLowerCase().max(254),
});

export type ComplimentaryInput = z.input<typeof complimentarySchema>;
export type Complimentary = z.output<typeof complimentarySchema>;
