import { sql } from "drizzle-orm";
import {
  char,
  check,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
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

// Paystack payloads carry no event id, so the key is derived from event + data.id + status.
export const webhookEvents = pgTable("webhook_events", {
  id: id(),
  provider: text().notNull(),
  eventKey: text().notNull().unique(),
  receivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp({ withTimezone: true }),
});
