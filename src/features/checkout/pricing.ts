// Order pricing. Pure functions over integers in kobo: the server is the only place a price is
// computed, from tier rows and promo rows it loaded itself, never from anything the client sent.

export type FeeSchedule = {
  // Paystack's local-card fee: a percentage plus a flat fee, the flat part waived on small
  // amounts, the whole fee capped. Kept in platform_settings so a price change needs no deploy.
  percentBps: number;
  flatMinor: number;
  flatWaivedBelowMinor: number;
  capMinor: number;
};

// Paystack Nigeria, local transactions (checked December 2026): 1.5% + ₦100,
// ₦100 waived under ₦2,500, capped at ₦2,000.
export const DEFAULT_PAYSTACK_FEE: FeeSchedule = {
  percentBps: 150,
  flatMinor: 10_000,
  flatWaivedBelowMinor: 250_000,
  capMinor: 200_000,
};

export type PriceLine = { tierId: string; unitPriceMinor: number; quantity: number };

export type PromoRule = {
  type: "percent" | "fixed";
  value: number;
  tierIds: string[] | null;
  minQuantity: number;
  maxUses: number | null;
  usedCount: number;
  startsAt: Date | null;
  endsAt: Date | null;
  isActive: boolean;
};

export type PromoResult = { ok: true; discountMinor: number } | { ok: false; message: string };

// What Paystack takes from a charge of `amount`. Rounded up, so our estimate is never low.
export function paystackFee(amount: number, schedule: FeeSchedule): number {
  if (amount <= 0) return 0;
  const percent = Math.ceil((amount * schedule.percentBps) / 10_000);
  const flat = amount < schedule.flatWaivedBelowMinor ? 0 : schedule.flatMinor;
  return Math.min(percent + flat, schedule.capMinor);
}

// The smallest charge that leaves at least `net` after Paystack's fee. The fee has a jump (the
// flat part) and a cap, so it's solved per region and then nudged past any rounding.
export function grossUp(net: number, schedule: FeeSchedule): number {
  if (net <= 0) return 0;
  const keep = 10_000 - schedule.percentBps;
  const belowThreshold = Math.min(Math.ceil((net * 10_000) / keep), net + schedule.capMinor);
  let total =
    belowThreshold < schedule.flatWaivedBelowMinor
      ? belowThreshold
      : Math.max(
          schedule.flatWaivedBelowMinor,
          Math.min(Math.ceil(((net + schedule.flatMinor) * 10_000) / keep), net + schedule.capMinor),
        );
  while (total - paystackFee(total, schedule) < net) total += 1;
  return total;
}

export function applyPromo(promo: PromoRule, lines: PriceLine[], now: Date): PromoResult {
  const expired = (promo.startsAt && now < promo.startsAt) || (promo.endsAt && now >= promo.endsAt);
  if (!promo.isActive || expired) return { ok: false, message: "This promo code isn't active." };
  if (promo.maxUses !== null && promo.usedCount >= promo.maxUses) {
    return { ok: false, message: "This promo code has been fully used." };
  }

  const eligible = lines.filter((line) => !promo.tierIds || promo.tierIds.includes(line.tierId));
  if (eligible.length === 0) return { ok: false, message: "This promo code doesn't apply to these tickets." };

  const quantity = eligible.reduce((sum, line) => sum + line.quantity, 0);
  if (quantity < promo.minQuantity) {
    return { ok: false, message: `This promo code needs at least ${promo.minQuantity} tickets.` };
  }

  const eligibleMinor = eligible.reduce((sum, line) => sum + line.unitPriceMinor * line.quantity, 0);
  const discountMinor =
    promo.type === "percent" ? Math.floor((eligibleMinor * promo.value) / 100) : Math.min(promo.value, eligibleMinor);
  return { ok: true, discountMinor };
}

export type OrderPrice = {
  subtotalMinor: number;
  discountMinor: number;
  // The platform's commission, part of the buyer fee; the organizer receives subtotal − discount.
  commissionMinor: number;
  buyerFeeMinor: number;
  totalMinor: number;
};

// The buyer pays the ticket price plus a fee that covers our commission and Paystack's charge
// on the whole amount (fee included). Free orders, including 100% discounts, carry no fee.
export function priceOrder(input: {
  lines: PriceLine[];
  discountMinor: number;
  commissionBps: number;
  schedule: FeeSchedule;
}): OrderPrice {
  const subtotalMinor = input.lines.reduce((sum, line) => sum + line.unitPriceMinor * line.quantity, 0);
  const discountMinor = Math.min(input.discountMinor, subtotalMinor);
  const ticketsMinor = subtotalMinor - discountMinor;
  if (ticketsMinor === 0) {
    return { subtotalMinor, discountMinor, commissionMinor: 0, buyerFeeMinor: 0, totalMinor: 0 };
  }

  const commissionMinor = Math.round((ticketsMinor * input.commissionBps) / 10_000);
  const totalMinor = grossUp(ticketsMinor + commissionMinor, input.schedule);
  return { subtotalMinor, discountMinor, commissionMinor, buyerFeeMinor: totalMinor - ticketsMinor, totalMinor };
}
