import type { refundPolicy } from "@/db/schema/events";

export type RefundPolicy = (typeof refundPolicy.enumValues)[number];

// The wording buyers see on the event page, at checkout and in their confirmation. Kept in one
// place because it's a promise: it has to read the same everywhere.
export const REFUND_POLICIES: Record<RefundPolicy, { title: string; detail: string }> = {
  no_refunds: {
    title: "No refunds",
    detail: "Unless the event is cancelled. Fees aren't refundable.",
  },
  until_7_days: {
    title: "Refunds up to 7 days before the event",
    detail: "After that, only if the event is cancelled. Fees aren't refundable.",
  },
};
