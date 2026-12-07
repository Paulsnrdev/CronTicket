// Turns an event's tiers into what the public pages show: the "from" price and the status badges.
// One function for cards and the details page, so they can never disagree.

export type TierForSummary = {
  priceMinor: number;
  quantity: number;
  soldCount: number;
  visibility: "public" | "hidden" | "presale";
  salesStartAt: Date | null;
  salesEndAt: Date | null;
};

export type EventBadge = "cancelled" | "ended" | "sold-out" | "selling-fast" | "coming-soon" | "presale" | "free";

export const BADGE_LABELS: Record<EventBadge, string> = {
  cancelled: "Cancelled",
  ended: "Event ended",
  "sold-out": "Sold out",
  "selling-fast": "Selling fast",
  "coming-soon": "Coming soon",
  presale: "Presale",
  free: "Free entry",
};

// Share of stock sold at which an event shows "Selling fast".
const SELLING_FAST_AT = 0.8;

export type TierSummary = {
  // Cheapest public tier, in kobo; null when nothing is on public sale.
  priceFrom: number | null;
  isFree: boolean;
  badges: EventBadge[];
};

const inWindow = (tier: TierForSummary, now: Date) =>
  (!tier.salesStartAt || tier.salesStartAt <= now) && (!tier.salesEndAt || tier.salesEndAt > now);

export function summarizeEvent(
  event: { status: string; endsAt: Date },
  tiers: TierForSummary[],
  now: Date,
): TierSummary {
  const publicTiers = tiers.filter((t) => t.visibility === "public");
  // Hidden tiers (comps, staff) never count towards what the public sees.
  const listed = tiers.filter((t) => t.visibility !== "hidden");

  const priceFrom = publicTiers.length ? Math.min(...publicTiers.map((t) => t.priceMinor)) : null;
  const isFree = publicTiers.length > 0 && publicTiers.every((t) => t.priceMinor === 0);

  if (event.status === "cancelled") return { priceFrom, isFree, badges: ["cancelled"] };
  if (event.endsAt <= now) return { priceFrom, isFree, badges: ["ended"] };

  const badges: EventBadge[] = [];
  const quantity = listed.reduce((sum, t) => sum + t.quantity, 0);
  const sold = listed.reduce((sum, t) => sum + t.soldCount, 0);

  if (quantity > 0 && sold >= quantity) {
    badges.push("sold-out");
  } else {
    if (quantity > 0 && sold / quantity >= SELLING_FAST_AT) badges.push("selling-fast");
    const notYetOnSale = publicTiers.length > 0 && publicTiers.every((t) => t.salesStartAt && t.salesStartAt > now);
    if (notYetOnSale) badges.push("coming-soon");
    if (tiers.some((t) => t.visibility === "presale" && inWindow(t, now))) badges.push("presale");
  }
  if (isFree) badges.push("free");

  return { priceFrom, isFree, badges };
}

export type TierStatus = "on-sale" | "few-left" | "sold-out" | "not-started" | "ended";

export const TIER_STATUS_LABELS: Record<TierStatus, string> = {
  "on-sale": "Available",
  "few-left": "Few left",
  "sold-out": "Sold out",
  "not-started": "Not on sale yet",
  ended: "Sales ended",
};

// "Few left" from the last 10% of a tier (at least the last one).
export function tierStatus(tier: TierForSummary, now: Date): TierStatus {
  const remaining = tier.quantity - tier.soldCount;
  if (remaining <= 0) return "sold-out";
  if (tier.salesStartAt && tier.salesStartAt > now) return "not-started";
  if (tier.salesEndAt && tier.salesEndAt <= now) return "ended";
  return remaining <= Math.max(1, Math.ceil(tier.quantity * 0.1)) ? "few-left" : "on-sale";
}
