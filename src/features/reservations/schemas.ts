import { z } from "zod";

export const reserveSchema = z.object({
  eventId: z.uuid(),
  items: z
    .array(z.object({ tierId: z.uuid(), quantity: z.int().min(1).max(50) }))
    .min(1, "Choose at least one ticket.")
    .max(20)
    .refine((items) => new Set(items.map((i) => i.tierId)).size === items.length, "Each ticket type can appear once."),
  presaleCode: z.string().trim().max(64).optional(),
});

export type ReserveInput = z.infer<typeof reserveSchema>;

// The ticket form posts one `qty:<tierId>` field per tier (a native <select>, so it works before
// JavaScript loads). Tiers left at 0 are dropped.
export function readReserveForm(formData: FormData) {
  const items: { tierId: string; quantity: number }[] = [];
  for (const [name, value] of formData) {
    if (!name.startsWith("qty:")) continue;
    const quantity = Number(value);
    if (quantity > 0) items.push({ tierId: name.slice(4), quantity });
  }
  const presaleCode = formData.get("presaleCode");
  return reserveSchema.safeParse({
    eventId: formData.get("eventId"),
    items,
    presaleCode: typeof presaleCode === "string" && presaleCode.trim() ? presaleCode : undefined,
  });
}
