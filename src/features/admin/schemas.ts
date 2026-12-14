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

const reason = z.string().trim().min(10, "Explain what needs to change, in a sentence or two.").max(1000);

// What an admin decides about an event. Rejecting and suspending need a reason the organizer will read.
export const eventDecisionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve") }),
  z.object({ action: z.literal("reject"), reason }),
  z.object({ action: z.literal("suspend"), reason }),
  z.object({ action: z.literal("reinstate") }),
]);

export type EventDecisionInput = z.input<typeof eventDecisionSchema>;

const STATUSES = ["draft", "pending_review", "published", "rejected", "suspended", "cancelled"] as const;

// The events list's filters. With no status given, the review queue is shown.
export function readEventFilters(params: Record<string, string | string[] | undefined>) {
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const status = one(params.status);
  const page = Number(one(params.page));
  return {
    q: one(params.q).slice(0, 100),
    status: status === "all" ? null : STATUSES.includes(status as (typeof STATUSES)[number]) ? (status as (typeof STATUSES)[number]) : ("pending_review" as const),
    page: Number.isInteger(page) && page > 1 && page < 10_000 ? page : 1,
  };
}

// Rejecting a payout: the organizer reads the reason, and the money goes back to their balance.
export const payoutRejectSchema = z.object({
  reason: z.string().trim().min(10, "Tell the organizer why, in a sentence or two.").max(500),
});

// Why an image or verification was rejected: sent to the organizer. Shaped for NoteForm.
export const organizerNoteSchema = z.object({
  note: z.string().trim().min(10, "Tell the organizer why, in a sentence or two.").max(500),
});

export const PAYOUT_VIEWS = {
  open: { label: "To do", statuses: ["requested", "approved", "processing"] },
  paid: { label: "Paid", statuses: ["paid"] },
  failed: { label: "Failed", statuses: ["failed"] },
  rejected: { label: "Rejected", statuses: ["rejected"] },
  cancelled: { label: "Cancelled by organizer", statuses: ["cancelled"] },
  all: { label: "All", statuses: null },
} as const;

export type PayoutView = keyof typeof PAYOUT_VIEWS;

// The payouts list's view, from the query string. With none given, the work still to do.
export function readPayoutView(params: Record<string, string | string[] | undefined>): PayoutView {
  const raw = Array.isArray(params.view) ? params.view[0] : params.view;
  return raw && Object.hasOwn(PAYOUT_VIEWS, raw) ? (raw as PayoutView) : "open";
}

// "unpaid" is every attempt that didn't go through: Paystack's failures stay pending until the
// expiry job marks them abandoned. "review" is money that came in but couldn't simply be accepted.
export const TRANSACTION_VIEWS = {
  all: "All",
  paid: "Paid",
  unpaid: "Not paid",
  review: "Needs review",
} as const;

export type TransactionView = keyof typeof TRANSACTION_VIEWS;

// The transactions list's search and view. With no view given, everything.
export function readTransactionFilters(params: Record<string, string | string[] | undefined>) {
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const view = one(params.view);
  const page = Number(one(params.page));
  return {
    q: one(params.q).slice(0, 100),
    view: Object.hasOwn(TRANSACTION_VIEWS, view) ? (view as TransactionView) : ("all" as const),
    page: Number.isInteger(page) && page > 1 && page < 10_000 ? page : 1,
  };
}

// The admin's fee and settlement settings, typed as on the form: a percentage, naira and days.
// The caps are well above today's 4.5% + ₦100, as a guard against a typo, not a business rule.
export const feeSettingsSchema = z
  .object({
    commissionPercent: z
      .string()
      .trim()
      .regex(/^\d{1,2}(\.\d{1,2})?$/, "Enter a percentage, e.g. 4.5.")
      .transform((percent) => Math.round(Number(percent) * 100))
      .pipe(z.number().max(2_000, "Keep the commission at 20% or less.")),
    commissionFlat: z
      .string()
      .trim()
      .regex(/^\d+(\.\d{1,2})?$/, "Enter an amount in naira, e.g. 100.")
      .transform((naira) => Math.round(Number(naira) * 100))
      .pipe(z.number().max(1_000_000, "Keep the flat fee at ₦10,000 or less.")),
    // At least 1: Paystack settles to CronTicket the next business day, and an organizer can't be
    // paid money we don't hold yet.
    settlementDays: z
      .string()
      .trim()
      .regex(/^\d{1,2}$/, "Enter a number of business days.")
      .transform(Number)
      .pipe(z.number().min(1, "At least 1 business day.").max(10, "At most 10 business days.")),
  })
  .transform((v) => ({ commissionBps: v.commissionPercent, commissionFlatMinor: v.commissionFlat, settlementDays: v.settlementDays }));

export type FeeSettingsInput = z.input<typeof feeSettingsSchema>;
export type FeeSettingsValues = z.output<typeof feeSettingsSchema>;

export const categorySchema = z.object({
  name: z.string().trim().min(2, "Name the category.").max(40, "Keep it under 40 characters."),
});

export type CategoryInput = z.input<typeof categorySchema>;

export const AUDIT_AREAS = { all: "Everything", users: "Users", events: "Events", money: "Money", settings: "Settings" } as const;
export type AuditArea = keyof typeof AUDIT_AREAS;

// The audit log's filters. A target is an id (uuid) or the "fees" settings key; anything else is dropped.
export function readAuditFilters(params: Record<string, string | string[] | undefined>) {
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const area = one(params.area);
  const target = one(params.target);
  const page = Number(one(params.page));
  return {
    area: Object.hasOwn(AUDIT_AREAS, area) ? (area as AuditArea) : ("all" as const),
    actor: one(params.actor).slice(0, 100),
    target: z.uuid().safeParse(target).success || target === "fees" ? target : "",
    page: Number.isInteger(page) && page > 1 && page < 10_000 ? page : 1,
  };
}
