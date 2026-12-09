CREATE TYPE "public"."fee_bearer" AS ENUM('buyer', 'organizer');--> statement-breakpoint
CREATE TYPE "public"."refund_policy" AS ENUM('no_refunds', 'until_7_days');--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT "orders_amounts_valid";--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "fee_bearer" "fee_bearer" DEFAULT 'buyer' NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "refund_policy" "refund_policy" DEFAULT 'no_refunds' NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "min_age" integer;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "commission_minor" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "fee_bearer" "fee_bearer" DEFAULT 'buyer' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "refund_policy" "refund_policy" DEFAULT 'no_refunds' NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_min_age_range" CHECK ("events"."min_age" IS NULL OR "events"."min_age" BETWEEN 1 AND 99);--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_amounts_valid" CHECK ("orders"."subtotal_minor" >= 0 AND "orders"."discount_minor" >= 0 AND "orders"."discount_minor" <= "orders"."subtotal_minor" AND "orders"."buyer_fee_minor" >= 0 AND "orders"."commission_minor" >= 0);