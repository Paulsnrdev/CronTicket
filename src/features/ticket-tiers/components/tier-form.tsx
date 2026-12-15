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
import { FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field";

import { createTierAction, updateTierAction } from "../actions";
import { TIER_PRESETS, tierSchema, type Tier, type TierInput } from "../schemas";

type Props = {
  eventId: string;
  defaultValues: TierInput;
  // Editing an existing tier; without it the form adds one.
  tierId?: string;
  // Whether the tier already has a presale code, so leaving the field blank keeps it.
  hasPresaleCode?: boolean;
  // Some have sold: price and group size are fixed.
  sold?: number;
  timezoneLabel: string;
};

export function TierForm({ eventId, defaultValues, tierId, hasPresaleCode = false, sold = 0, timezoneLabel }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<TierInput, unknown, Tier>({ resolver: zodResolver(tierSchema), defaultValues, mode: "onTouched" });
  const visibility = useWatch({ control: form.control, name: "visibility" });
  const back = `/organizer/events/${eventId}/tickets`;

  async function onSubmit() {
    setError(null);
    // The form's own text goes to the server, which parses it with the same schema. The parsed
    // values (numbers, kobo) would fail that second parse.
    const values = form.getValues();
    const result = tierId ? await updateTierAction(tierId, values) : await createTierAction(eventId, values);
    if (!result.ok) {
      for (const [field, messages] of Object.entries(result.error.fields ?? {})) {
        form.setError(field as keyof TierInput, { message: messages[0] });
      }
      setError(result.error.message);
      return;
    }
    toast.success(tierId ? "Ticket type saved." : "Ticket type added.");
    router.push(back);
    router.refresh();
  }

  return (
    <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-6">
      <FormAlert message={error} />

      {!tierId && (
        <FieldSet>
          <FieldLegend variant="label">Start from</FieldLegend>
          <div className="flex flex-wrap gap-2">
            {TIER_PRESETS.map((preset) => (
              <Button
                key={preset.name}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  form.setValue("name", preset.name, { shouldValidate: true });
                  form.setValue("ticketsPerUnit", String(preset.ticketsPerUnit));
                  // A table is bought one at a time.
                  if (preset.ticketsPerUnit > 1) form.setValue("maxPerOrder", "1");
                }}
              >
                {preset.name}
              </Button>
            ))}
          </div>
        </FieldSet>
      )}

      <FieldGroup>
        <FormField control={form.control} name="name" label="Name" />
        <FormField control={form.control} name="description" label="Description (optional)" description={'What\'s included, e.g. "Front rows and a welcome drink".'} multiline />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="price"
            label="Price (₦)"
            description={sold > 0 ? "Fixed: tickets have sold." : "0 for free tickets."}
          />
          <FormField control={form.control} name="quantity" label="How many to sell" description={sold > 0 ? `${sold.toLocaleString("en-NG")} sold so far.` : undefined} />
          <FormField
            control={form.control}
            name="ticketsPerUnit"
            label="People per purchase"
            description={sold > 0 ? "Fixed: tickets have sold." : "1 for single tickets; 10 for a table of ten. Each person gets their own ticket."}
          />
          <div className="grid grid-cols-2 gap-4">
            <FormField control={form.control} name="minPerOrder" label="Min per order" />
            <FormField control={form.control} name="maxPerOrder" label="Max per order" />
          </div>
        </div>
      </FieldGroup>

      <FieldSet>
        <FieldLegend variant="label">When it&apos;s on sale (optional)</FieldLegend>
        <p className="-mt-1 text-sm text-muted-foreground">Leave blank to sell from now until the event ends. Times are {timezoneLabel}.</p>
        <div className="grid gap-4 sm:grid-cols-4">
          <FormField control={form.control} name="salesStartDate" label="Starts" type="date" />
          <FormField control={form.control} name="salesStartTime" label="at" type="time" />
          <FormField control={form.control} name="salesEndDate" label="Ends" type="date" />
          <FormField control={form.control} name="salesEndTime" label="at" type="time" />
        </div>
      </FieldSet>

      <FieldGroup>
        <RadioCards
          form={form}
          name="visibility"
          legend="Who can buy it"
          options={[
            { value: "public", title: "Everyone", detail: "Listed on the event page." },
            { value: "presale", title: "Presale", detail: "Listed, but buyers need a code you share." },
            { value: "hidden", title: "Nobody (hidden)", detail: "Not shown or sold. For retired types and complimentary tickets." },
          ]}
        />
        {visibility === "presale" && (
          <FormField
            control={form.control}
            name="presaleCode"
            label={hasPresaleCode ? "New presale code (optional)" : "Presale code"}
            description={hasPresaleCode ? "Leave blank to keep the current code. We can't show it: it's stored scrambled." : "Buyers type this to unlock the tickets. Not case-sensitive."}
          />
        )}
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" {...form.register("isTransferable")} className="mt-0.5 size-4 shrink-0 accent-primary" />
          <span>
            <span className="font-medium">Buyers can transfer these tickets</span>
            <span className="block text-muted-foreground">Send them to someone else by email from their account.</span>
          </span>
        </label>
      </FieldGroup>

      <div className="flex flex-wrap justify-end gap-3">
        <Button type="button" variant="outline" onClick={() => router.push(back)}>
          Cancel
        </Button>
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? "Saving…" : tierId ? "Save ticket type" : "Add ticket type"}
        </Button>
      </div>
    </form>
  );
}
