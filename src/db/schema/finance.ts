import { sql } from "drizzle-orm";
import {
  char,
  check,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { createdAt, id, money, timestamps } from "./columns";
import { orders } from "./orders";
import { organizerProfiles, payoutAccounts } from "./organizers";
import { refunds } from "./payments";

export const payoutStatus = pgEnum("payout_status", [
  "requested",
  "approved",
  "processing",
  "paid",
  "failed",
  "rejected",
  // Withdrawn by the organizer before an admin acted on it.
  "cancelled",
]);

export const payouts = pgTable(
  "payouts",
  {
    id: id(),
    organizerId: uuid()
      .notNull()
      .references(() => organizerProfiles.id, { onDelete: "restrict" }),
    payoutAccountId: uuid()
      .notNull()
      .references(() => payoutAccounts.id, { onDelete: "restrict" }),
    amountMinor: money().notNull(),
    currency: char({ length: 3 }).notNull(),
    reference: text().notNull().unique(),
    status: payoutStatus().notNull().default("requested"),
    paystackTransferCode: text(),
    reviewedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp({ withTimezone: true }),
    failureReason: text(),
    paidAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("payouts_amount_positive", sql`${t.amountMinor} > 0`),
    index("payouts_organizer_created_idx").on(t.organizerId, t.createdAt),
    index("payouts_status_idx").on(t.status),
  ],
);

export const ledgerType = pgEnum("ledger_type", [
  "sale",
  "refund",
  "chargeback",
  "release",
  "payout",
  "payout_reversal",
]);

export const ledgerBucket = pgEnum("ledger_bucket", ["pending", "available", "paid_out"]);

// Append-only: a trigger (see migrations) rejects UPDATE and DELETE.
// Balance per bucket = SUM(amount_minor) for an organizer.
export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: id(),
    organizerId: uuid()
      .notNull()
      .references(() => organizerProfiles.id, { onDelete: "restrict" }),
    type: ledgerType().notNull(),
    bucket: ledgerBucket().notNull(),
    // Signed: credits are positive, debits negative.
    amountMinor: money().notNull(),
    currency: char({ length: 3 }).notNull(),
    orderId: uuid().references(() => orders.id, { onDelete: "restrict" }),
    refundId: uuid().references(() => refunds.id, { onDelete: "restrict" }),
    payoutId: uuid().references(() => payouts.id, { onDelete: "restrict" }),
    createdAt: createdAt(),
  },
  (t) => [
    check("ledger_entries_amount_nonzero", sql`${t.amountMinor} <> 0`),
    check(
      "ledger_entries_has_source",
      sql`num_nonnulls(${t.orderId}, ${t.refundId}, ${t.payoutId}) >= 1`,
    ),
    // Re-running the same money movement can never post it twice.
    unique("ledger_entries_idempotency_unique")
      .on(t.type, t.bucket, t.orderId, t.refundId, t.payoutId)
      .nullsNotDistinct(),
    index("ledger_entries_organizer_bucket_idx").on(t.organizerId, t.bucket),
  ],
);
