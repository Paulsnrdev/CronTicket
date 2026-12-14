import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { id, money, timestamps } from "./columns";
import { orders } from "./orders";

export const paymentStatus = pgEnum("payment_status", [
  "pending",
  "success",
  "failed",
  "abandoned",
]);

// One row per Paystack transaction attempt; an order can have several.
export const payments = pgTable(
  "payments",
  {
    id: id(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    provider: text().notNull().default("paystack"),
    reference: text().notNull().unique(),
    amountMinor: money().notNull(),
    currency: char({ length: 3 }).notNull(),
    status: paymentStatus().notNull().default("pending"),
    providerTransactionId: text(),
    channel: text(),
    providerFeeMinor: money(),
    paidAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("payments_amount_positive", sql`${t.amountMinor} > 0`),
    index("payments_order_id_idx").on(t.orderId),
    index("payments_status_created_idx").on(t.status, t.createdAt),
  ],
);

export const refundStatus = pgEnum("refund_status", ["pending", "processed", "failed"]);

export const refunds = pgTable(
  "refunds",
  {
    id: id(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    paymentId: uuid()
      .notNull()
      .references(() => payments.id, { onDelete: "restrict" }),
    amountMinor: money().notNull(),
    reason: text().notNull(),
    status: refundStatus().notNull().default("pending"),
    // An admin refund of issued tickets: when Paystack confirms it, the organizer's share of the
    // sale is taken back. False for automatic refunds of payments that issued no tickets.
    reversesSale: boolean().notNull().default(false),
    providerRefundId: text().unique(),
    initiatedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    processedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("refunds_amount_positive", sql`${t.amountMinor} > 0`),
    index("refunds_order_id_idx").on(t.orderId),
  ],
);

export const refundRequestStatus = pgEnum("refund_request_status", ["pending", "approved", "declined"]);

// A buyer asking for their money back under the event's refund policy; an admin decides.
export const refundRequests = pgTable(
  "refund_requests",
  {
    id: id(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    reason: text().notNull(),
    status: refundRequestStatus().notNull().default("pending"),
    decidedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp({ withTimezone: true }),
    // Shown to the buyer when a request is declined.
    decisionNote: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("refund_requests_one_pending_idx")
      .on(t.orderId)
      .where(sql`${t.status} = 'pending'`),
    index("refund_requests_status_created_idx").on(t.status, t.createdAt),
  ],
);

// Paystack payloads carry no event id, so the key is derived from event + data.id + status.
export const webhookEvents = pgTable("webhook_events", {
  id: id(),
  provider: text().notNull(),
  eventKey: text().notNull().unique(),
  receivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp({ withTimezone: true }),
});
