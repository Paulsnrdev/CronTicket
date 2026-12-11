import { z } from "zod";

const optionalDate = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date.")]);
const optionalTime = z.union([z.literal(""), z.string().regex(/^\d{2}:\d{2}$/, "Choose a time.")]);
const wholeNumber = /^\d+$/;

// The promo code form, shared by the browser and the server action. Numbers arrive as the
// strings the inputs hold; the value is a percent or naira depending on the type. Dates are on
// the event's clock; the service converts them.
export const promoSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9-]{4,32}$/, "Use 4 to 32 letters, numbers or dashes."),
    type: z.enum(["percent", "fixed"]),
    value: z.string().trim(),
    // Empty means every ticket type.
    tierIds: z.array(z.uuid()).max(50),
    minQuantity: z.string().trim().regex(wholeNumber, "Enter a whole number.").transform(Number).pipe(z.number().min(1, "At least 1.").max(50, "Keep it at 50 or less.")),
    // Blank means no limit.
    maxUses: z.union([
      z.literal("").transform(() => null),
      z.string().trim().regex(wholeNumber, "Enter a whole number, or leave it blank.").transform(Number).pipe(z.number().min(1, "At least 1.").max(1_000_000, "That's too many.")),
    ]),
    startsDate: optionalDate,
    startsTime: optionalTime,
    endsDate: optionalDate,
    endsTime: optionalTime,
  })
  .transform((input, ctx) => {
    const issue = (path: string, message: string) => {
      ctx.addIssue({ code: "custom", path: [path], message });
      return z.NEVER;
    };
    if (Boolean(input.startsDate) !== Boolean(input.startsTime)) return issue("startsTime", "Enter both a date and a time, or neither.");
    if (Boolean(input.endsDate) !== Boolean(input.endsTime)) return issue("endsTime", "Enter both a date and a time, or neither.");

    // Percent: a whole number 1–100. Fixed: naira, stored in kobo.
    let value: number;
    if (input.type === "percent") {
      if (!wholeNumber.test(input.value) || Number(input.value) < 1 || Number(input.value) > 100) {
        return issue("value", "Enter a whole percent from 1 to 100.");
      }
      value = Number(input.value);
    } else {
      if (!/^\d+(\.\d{1,2})?$/.test(input.value) || Number(input.value) <= 0) return issue("value", "Enter an amount in naira, e.g. 2000.");
      if (Number(input.value) > 10_000_000) return issue("value", "That amount is too high.");
      value = Math.round(Number(input.value) * 100);
    }
    return { ...input, value, tierIds: [...new Set(input.tierIds)] };
  });

export type PromoInput = z.input<typeof promoSchema>;
export type Promo = z.output<typeof promoSchema>;
