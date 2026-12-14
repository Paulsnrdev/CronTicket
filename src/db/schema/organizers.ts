import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { createdAt, id, timestamps } from "./columns";

export const verificationStatus = pgEnum("verification_status", [
  "unverified",
  "pending",
  "verified",
  "rejected",
]);

export const reviewStatus = pgEnum("review_status", ["pending", "approved", "rejected"]);

export const organizerProfiles = pgTable("organizer_profiles", {
  id: id(),
  userId: uuid()
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "restrict" }),
  slug: text().notNull().unique(),
  displayName: text().notNull(),
  businessName: text(),
  email: text().notNull(),
  phone: text().notNull(),
  description: text(),
  logoUrl: text(),
  // A new logo waiting for an admin; logos show on every event page, so each one is reviewed.
  pendingLogoUrl: text(),
  verificationStatus: verificationStatus().notNull().default("unverified"),
  verifiedAt: timestamp({ withTimezone: true }),
  ...timestamps,
});

export type VerificationDocument = {
  kind: "cac_certificate" | "government_id" | "utility_bill" | "other";
  // Cloudinary public id of an authenticated (non-public) asset.
  publicId: string;
  // As Cloudinary reported them when the documents were submitted.
  format: string;
  pages: number;
};

export const organizerVerifications = pgTable(
  "organizer_verifications",
  {
    id: id(),
    organizerId: uuid()
      .notNull()
      .references(() => organizerProfiles.id, { onDelete: "cascade" }),
    documents: jsonb().$type<VerificationDocument[]>().notNull(),
    status: reviewStatus().notNull().default("pending"),
    reviewedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp({ withTimezone: true }),
    rejectionReason: text(),
    createdAt: createdAt(),
  },
  (t) => [index("organizer_verifications_status_idx").on(t.status, t.createdAt)],
);

// The full account number goes to Paystack once and is never stored here.
export const payoutAccounts = pgTable(
  "payout_accounts",
  {
    id: id(),
    organizerId: uuid()
      .notNull()
      .references(() => organizerProfiles.id, { onDelete: "cascade" }),
    bankCode: text().notNull(),
    bankName: text().notNull(),
    accountName: text().notNull(),
    accountLast4: char({ length: 4 }).notNull(),
    paystackRecipientCode: text().notNull().unique(),
    isDefault: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("payout_accounts_one_default_idx")
      .on(t.organizerId)
      .where(sql`${t.isDefault}`),
  ],
);
