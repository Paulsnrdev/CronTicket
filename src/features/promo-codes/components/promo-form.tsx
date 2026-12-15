"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { FormAlert } from "@/components/shared/form-alert";
import { RadioCards } from "@/components/shared/form-controls";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldError, FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field";

import { createPromoCodeAction, updatePromoCodeAction } from "../actions";
import { promoSchema, type Promo, type PromoInput } from "../schemas";

type Props = {
  eventId: string;
  defaultValues: PromoInput;
  tiers: { id: string; name: string }[];
  // Editing an existing code; without it the form adds one.
  promoId?: string;
  // Buyers have used it: the code itself is fixed.
  used?: number;
  timezoneLabel: string;
};

// Letters and digits that can't be mistaken for each other when read aloud or off a flyer.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const randomCode = () => Array.from(crypto.getRandomValues(new Uint32Array(8)), (n) => ALPHABET[n % ALPHABET.length]).join("");

export function PromoForm({ eventId, defaultValues, tiers, promoId, used = 0, timezoneLabel }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<PromoInput, unknown, Promo>({ resolver: zodResolver(promoSchema), defaultValues, mode: "onTouched" });
  const type = useWatch({ control: form.control, name: "type" });
  const tierIds = useWatch({ control: form.control, name: "tierIds" });
  const back = `/organizer/events/${eventId}/promo-codes`;

  async function onSubmit() {
    setError(null);
    // The form's own text goes to the server, which parses it with the same schema.
    const values = form.getValues();
    const result = promoId ? await updatePromoCodeAction(promoId, values) : await createPromoCodeAction(eventId, values);
    if (!result.ok) {
      for (const [field, messages] of Object.entries(result.error.fields ?? {})) {
        form.setError(field as keyof PromoInput, { message: messages[0] });
      }
      setError(result.error.message);
      return;
    }
    toast.success(promoId ? "Promo code saved." : "Promo code added.");
    router.push(back);
    router.refresh();
  }

  function toggleTier(id: string, checked: boolean) {
    const next = checked ? [...tierIds, id] : tierIds.filter((tierId) => tierId !== id);
    form.setValue("tierIds", next, { shouldDirty: true });
  }

  const tierError = form.formState.errors.tierIds?.message;

  return (
    <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-6">
      <FormAlert message={error} />

      <FieldGroup>
        <div className="flex flex-col gap-2">
          <FormField
            control={form.control}
            name="code"
            label="Code"
            readOnly={used > 0}
            description={used > 0 ? "Fixed: buyers have used it." : "What buyers type at checkout, e.g. EARLYBIRD. Not case-sensitive."}
          />
          {used === 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => form.setValue("code", randomCode(), { shouldValidate: true })}
            >
              Generate a code
            </Button>
          )}
        </div>
        <RadioCards
          form={form}
          name="type"
          legend="Discount"
          options={[
            { value: "percent", title: "Percentage off", detail: "e.g. 10% off the tickets." },
            { value: "fixed", title: "Amount off", detail: "e.g. ₦2,000 off the order." },
          ]}
        />
        <FormField
          control={form.control}
          name="value"
          label={type === "percent" ? "Percent off" : "Amount off (₦)"}
          description={type === "percent" ? "1 to 100. 100 makes the tickets free." : "Taken off the order once, never more than the tickets cost."}
        />
      </FieldGroup>

      {tiers.length > 0 && (
        <FieldSet>
          <FieldLegend variant="label">Ticket types</FieldLegend>
          <p className="-mt-1 text-sm text-muted-foreground">Leave all unticked for every ticket type, including ones you add later.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {tiers.map((tier) => (
              <label key={tier.id} className="flex items-center gap-3 rounded-lg border p-3 text-sm has-checked:border-primary has-checked:bg-primary/5">
                <input
                  type="checkbox"
                  checked={tierIds.includes(tier.id)}
                  onChange={(e) => toggleTier(tier.id, e.target.checked)}
                  className="size-4 shrink-0 accent-primary"
                />
                {tier.name}
              </label>
            ))}
          </div>
          {tierError && <FieldError>{tierError}</FieldError>}
        </FieldSet>
      )}

      <FieldGroup>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="minQuantity"
            label="Minimum tickets"
            description="For group deals, e.g. 4 to need at least four. Counts only the ticket types above."
          />
          <FormField
            control={form.control}
            name="maxUses"
            label="Total uses (optional)"
            description={used > 0 ? `Used ${used.toLocaleString("en-NG")} times so far. Blank for no limit.` : "How many orders can use it. Blank for no limit."}
          />
        </div>
      </FieldGroup>

      <FieldSet>
        <FieldLegend variant="label">When it works (optional)</FieldLegend>
        <p className="-mt-1 text-sm text-muted-foreground">Leave blank to work from now until the event. Times are {timezoneLabel}.</p>
        <div className="grid gap-4 sm:grid-cols-4">
          <FormField control={form.control} name="startsDate" label="From" type="date" />
          <FormField control={form.control} name="startsTime" label="at" type="time" />
          <FormField control={form.control} name="endsDate" label="Until" type="date" />
          <FormField control={form.control} name="endsTime" label="at" type="time" />
        </div>
      </FieldSet>

      <div className="flex flex-wrap justify-end gap-3">
        <Button type="button" variant="outline" onClick={() => router.push(back)}>
          Cancel
        </Button>
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? "Saving…" : promoId ? "Save promo code" : "Add promo code"}
        </Button>
      </div>
    </form>
  );
}
