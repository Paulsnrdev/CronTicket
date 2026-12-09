import { inArray } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { z } from "zod";

import * as schema from "@/db/schema";
import { logger } from "@/lib/logger";

import { DEFAULT_PAYSTACK_FEE, type FeeSchedule } from "./pricing";

const { platformSettings } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// 4.5% + ₦100 per paid ticket.
const DEFAULT_COMMISSION_BPS = 450;
const DEFAULT_COMMISSION_FLAT_MINOR = 10_000;

const commissionSchema = z.int().min(0).max(5_000);
const flatSchema = z.int().min(0).max(1_000_000);
const feeSchema = z.object({
  percentBps: z.int().min(0).max(1_000),
  flatMinor: z.int().min(0),
  flatWaivedBelowMinor: z.int().min(0),
  capMinor: z.int().min(0),
});

export type FeeSettings = { commissionBps: number; commissionFlatMinor: number; schedule: FeeSchedule };

// The admin-set commission (Phase 8 edits it) and Paystack's fee schedule. A missing or malformed
// row falls back to the default and is logged, so a bad setting can't stop sales.
export async function getFeeSettings(db: Db): Promise<FeeSettings> {
  const rows = await db
    .select()
    .from(platformSettings)
    .where(inArray(platformSettings.key, ["commission_rate_bps", "commission_flat_minor", "paystack_fee"]));
  const value = (key: string) => rows.find((row) => row.key === key)?.value;

  const commission = commissionSchema.safeParse(value("commission_rate_bps"));
  const flat = flatSchema.safeParse(value("commission_flat_minor"));
  const schedule = feeSchema.safeParse(value("paystack_fee"));
  if (!commission.success || !flat.success || !schedule.success) {
    logger.warn("Fee settings missing or invalid; using defaults", {
      commission: commission.success,
      commissionFlat: flat.success,
      paystackFee: schedule.success,
    });
  }
  return {
    commissionBps: commission.success ? commission.data : DEFAULT_COMMISSION_BPS,
    commissionFlatMinor: flat.success ? flat.data : DEFAULT_COMMISSION_FLAT_MINOR,
    schedule: schedule.success ? schedule.data : DEFAULT_PAYSTACK_FEE,
  };
}
