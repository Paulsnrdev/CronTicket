import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { createdAt, id, money, timestamps } from "./columns";
import { events, feeBearer, promoCodes, refundPolicy, ticketTiers } from "./events";

export const reservationStatus = pgEnum("reservation_status", [
  "active",
  "converted",
  "expired",
  "released",
]);

export type ReservationItem = { tierId: string; quantity: number };

// Mirrors the Redis hold so inventory can be rebuilt from Postgres alone.
export const bookingReservations = pgTable(
  "booking_reservations",
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "restrict" }),
    userId: uuid().references(() => users.id, { onDelete: "set null" }),
    items: jsonb().$type<ReservationItem[]>().notNull(),
    status: reservationStatus().notNull().default("active"),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [
    index("booking_reservations_status_expires_idx").on(t.status, t.expiresAt),
    index("booking_reservations_event_id_idx").on(t.eventId),
  ],
);

export const orderStatus = pgEnum("order_status", [
  "pending",
  "paid",
  "failed",
  "expired",
  "refunded",
  "partially_refunded",
  "needs_review",
]);

export const orders = pgTable(
  "orders",
  {
    id: id(),
    reference: text().notNull().unique(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "restrict" }),
    // Null for guest checkout.
    userId: uuid().references(() => users.id, { onDelete: "set null" }),
    reservationId: uuid()
      .notNull()
      .unique()
      .references(() => bookingReservations.id, { onDelete: "restrict" }),
    buyerName: text().notNull(),
    buyerEmail: text().notNull(),
    buyerPhone: text().notNull(),
    currency: char({ length: 3 }).notNull(),
    subtotalMinor: money().notNull(),
    discountMinor: money().notNull().default(0),
    // Everything the buyer pays on top of the tickets: the processing fee, plus the commission
    // when the event passes it on.
    buyerFeeMinor: money().notNull().default(0),
    totalMinor: money().notNull(),
    // Snapshots at purchase time, so later setting or event changes don't rewrite past orders.
    commissionRateBps: integer().notNull(),
    // The platform's commission on this order, whoever paid it.
    commissionMinor: money().notNull().default(0),
    feeBearer: feeBearer().notNull().default("buyer"),
    refundPolicy: refundPolicy().notNull().default("no_refunds"),
    promoCodeId: uuid().references(() => promoCodes.id, { onDelete: "set null" }),
    // Given by the organizer for free: no payment, no fees, nothing owed to them.
    isComplimentary: boolean().notNull().default(false),
    status: orderStatus().notNull().default("pending"),
    // Hash of the secret in the guest order link.
    accessKeyHash: text().notNull(),
    paidAt: timestamp({ withTimezone: true }),
    confirmationSentAt: timestamp({ withTimezone: true }),
    // The day-before reminder, claimed like the confirmation so it goes once.
    reminderSentAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check(
      "orders_amounts_valid",
      sql`${t.subtotalMinor} >= 0 AND ${t.discountMinor} >= 0 AND ${t.discountMinor} <= ${t.subtotalMinor} AND ${t.buyerFeeMinor} >= 0 AND ${t.commissionMinor} >= 0`,
    ),
    check(
      "orders_total_matches",
      sql`${t.totalMinor} = ${t.subtotalMinor} - ${t.discountMinor} + ${t.buyerFeeMinor}`,
    ),
    index("orders_event_status_idx").on(t.eventId, t.status),
    index("orders_user_id_idx").on(t.userId),
    index("orders_buyer_email_idx").on(sql`lower(${t.buyerEmail})`),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: id(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    tierId: uuid()
      .notNull()
      .references(() => ticketTiers.id, { onDelete: "restrict" }),
    // Snapshots, so later tier edits don't rewrite past orders.
    tierName: text().notNull(),
    unitPriceMinor: money().notNull(),
    ticketsPerUnit: integer().notNull(),
    quantity: integer().notNull(),
  },
  (t) => [
    check("order_items_quantity_positive", sql`${t.quantity} > 0`),
    index("order_items_order_id_idx").on(t.orderId),
  ],
);

export const ticketStatus = pgEnum("ticket_status", ["valid", "cancelled", "refunded"]);

export const tickets = pgTable(
  "tickets",
  {
    id: id(),
    orderItemId: uuid()
      .notNull()
      .references(() => orderItems.id, { onDelete: "restrict" }),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "restrict" }),
    tierId: uuid()
      .notNull()
      .references(() => ticketTiers.id, { onDelete: "restrict" }),
    // Position within the order item; unique with orderItemId so fulfilment can't issue twice.
    seq: integer().notNull(),
    // Short manual-entry code shown under the QR.
    code: text().notNull().unique(),
    // Bumped on transfer or cancellation to invalidate every earlier QR.
    tokenVersion: integer().notNull().default(1),
    holderName: text().notNull(),
    holderEmail: text().notNull(),
    ownerUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    status: ticketStatus().notNull().default("valid"),
    checkedInAt: timestamp({ withTimezone: true }),
    checkedInBy: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    unique("tickets_order_item_seq_unique").on(t.orderItemId, t.seq),
    index("tickets_event_status_idx").on(t.eventId, t.status),
    index("tickets_owner_user_id_idx").on(t.ownerUserId),
    index("tickets_holder_email_idx").on(sql`lower(${t.holderEmail})`),
  ],
);

export const transferStatus = pgEnum("transfer_status", [
  "pending",
  "accepted",
  "cancelled",
  "expired",
]);

export const ticketTransfers = pgTable(
  "ticket_transfers",
  {
    id: id(),
    ticketId: uuid()
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    fromUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    toEmail: text().notNull(),
    toUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    tokenHash: text().notNull().unique(),
    status: transferStatus().notNull().default("pending"),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    acceptedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("ticket_transfers_one_pending_idx")
      .on(t.ticketId)
      .where(sql`${t.status} = 'pending'`),
  ],
);

export const checkInMethod = pgEnum("check_in_method", ["qr", "manual"]);

export const checkInResult = pgEnum("check_in_result", [
  "admitted",
  "already_used",
  "invalid",
  "wrong_event",
  "cancelled",
]);

// Every scan attempt is recorded; only one "admitted" row per ticket can exist.
export const checkIns = pgTable(
  "check_ins",
  {
    id: id(),
    // Null when the scanned code matched no ticket.
    ticketId: uuid().references(() => tickets.id, { onDelete: "cascade" }),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    scannedBy: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    method: checkInMethod().notNull(),
    result: checkInResult().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("check_ins_one_admission_idx")
      .on(t.ticketId)
      .where(sql`${t.result} = 'admitted'`),
    index("check_ins_event_created_idx").on(t.eventId, t.createdAt),
  ],
);
