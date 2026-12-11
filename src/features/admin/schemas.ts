import { z } from "zod";

export const suspendSchema = z.object({
  reason: z.string().trim().min(3, "Say why, for the audit log.").max(500),
});

export type SuspendInput = z.input<typeof suspendSchema>;

const ROLES = ["attendee", "organizer", "admin"] as const;

// The users list's search box and filters, from the query string. Anything odd falls back.
export function readUserFilters(params: Record<string, string | string[] | undefined>) {
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const role = one(params.role);
  const page = Number(one(params.page));
  return {
    q: one(params.q).slice(0, 100),
    role: ROLES.includes(role as (typeof ROLES)[number]) ? (role as (typeof ROLES)[number]) : null,
    suspended: one(params.suspended) === "1",
    page: Number.isInteger(page) && page > 1 && page < 10_000 ? page : 1,
  };
}
