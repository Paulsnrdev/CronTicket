import type { HoldItem } from "./inventory";

export type SelectableEvent = { status: string; endsAt: Date };

export type SelectableTier = {
  id: string;
  name: string;
  visibility: "public" | "hidden" | "presale";
  quantity: number;
  soldCount: number;
  minPerOrder: number;
  maxPerOrder: number;
  salesStartAt: Date | null;
  salesEndAt: Date | null;
};

// Everything about a selection that Postgres can decide, checked before any stock is held.
// Returns the message to show, or null when the selection may be reserved. Presale codes are
// checked separately because hashing them is async.
export function selectionError(
  event: SelectableEvent,
  tiers: SelectableTier[],
  items: HoldItem[],
  now: Date,
): string | null {
  if (event.status !== "published") return "Tickets for this event aren't on sale.";
  if (event.endsAt <= now) return "This event has ended.";

  for (const item of items) {
    const tier = tiers.find((t) => t.id === item.tierId);
    // Hidden tiers are for complimentary tickets; they can't be bought.
    if (!tier || tier.visibility === "hidden") return "One of the selected tickets isn't available.";
    if (tier.salesStartAt && tier.salesStartAt > now) return `${tier.name} tickets aren't on sale yet.`;
    if (tier.salesEndAt && tier.salesEndAt <= now) return `Sales for ${tier.name} tickets have closed.`;
    if (item.quantity < tier.minPerOrder || item.quantity > tier.maxPerOrder) {
      return tier.minPerOrder === 1
        ? `You can buy up to ${tier.maxPerOrder} ${tier.name} per order.`
        : `Choose between ${tier.minPerOrder} and ${tier.maxPerOrder} ${tier.name}.`;
    }
    if (item.quantity > tier.quantity - tier.soldCount) return `${tier.name} is sold out.`;
  }
  return null;
}
