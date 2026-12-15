import { z } from "zod";

import { nairaToKobo } from "@/lib/money";

export const MAX_PRICE_NAIRA = 10_000_000;

const whole = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .regex(/^\d+$/, `Enter ${label} as a whole number.`)
    .transform(Number)
    .pipe(z.number().min(min, `${label[0].toUpperCase()}${label.slice(1)} must be at least ${min}.`).max(max, `Keep ${label} at ${max.toLocaleString("en-NG")} or less.`));

const optionalDate = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date.")]);
const optionalTime = z.union([z.literal(""), z.string().regex(/^\d{2}:\d{2}$/, "Choose a time.")]);

// The ticket type form, shared by the browser and the server action. Numbers arrive as the
// strings the inputs hold. Sales dates are on the event's clock; the service converts them.
export const tierSchema = z
  .object({
    name: z.string().trim().min(2, "Use at least 2 characters.").max(60, "Keep it under 60 characters."),
    description: z.string().trim().max(300, "Keep it under 300 characters."),
    price: z
      .string()
      .trim()
      .regex(/^\d+(\.\d{1,2})?$/, "Enter a price in naira, e.g. 5000. Use 0 for free tickets.")
      .transform(Number)
      .pipe(z.number().max(MAX_PRICE_NAIRA, "That price is too high."))
      .transform(nairaToKobo),
    quantity: whole("the quantity", 1, 100_000),
    ticketsPerUnit: whole("the number of people", 1, 50),
    minPerOrder: whole("the minimum", 1, 50),
    maxPerOrder: whole("the maximum", 1, 50),
    salesStartDate: optionalDate,
    salesStartTime: optionalTime,
    salesEndDate: optionalDate,
    salesEndTime: optionalTime,
    visibility: z.enum(["public", "hidden", "presale"]),
    // Blank on an existing presale tier keeps its current code.
    presaleCode: z.union([
      z.literal(""),
      z.string().trim().regex(/^[A-Za-z0-9-]{4,32}$/, "Use 4 to 32 letters, numbers or dashes."),
    ]),
    isTransferable: z.boolean(),
  })
  .superRefine((value, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (typeof value.minPerOrder === "number" && typeof value.maxPerOrder === "number" && value.minPerOrder > value.maxPerOrder) {
      issue("maxPerOrder", "The maximum can't be less than the minimum.");
    }
    if (Boolean(value.salesStartDate) !== Boolean(value.salesStartTime)) issue("salesStartTime", "Enter both a date and a time, or neither.");
    if (Boolean(value.salesEndDate) !== Boolean(value.salesEndTime)) issue("salesEndTime", "Enter both a date and a time, or neither.");
  });

export type TierInput = z.input<typeof tierSchema>;
export type Tier = z.output<typeof tierSchema>;

export const MAX_NEW_TIERS = 20;

// The add page saves several ticket types at once. The edit page uses the same shape with one.
export const tierListSchema = z.object({
  tiers: z.array(tierSchema).min(1, "Add at least one ticket type.").max(MAX_NEW_TIERS, `Add up to ${MAX_NEW_TIERS} at a time.`),
});

export type TierListInput = z.input<typeof tierListSchema>;
export type TierList = z.output<typeof tierListSchema>;

// Starting points for the name and group size; organizers can still type anything.
export const TIER_PRESETS = [
  { name: "Early Bird", ticketsPerUnit: 1 },
  { name: "Regular", ticketsPerUnit: 1 },
  { name: "VIP", ticketsPerUnit: 1 },
  { name: "VVIP", ticketsPerUnit: 1 },
  { name: "Table for 5", ticketsPerUnit: 5 },
  { name: "Table for 10", ticketsPerUnit: 10 },
] as const;
