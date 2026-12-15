"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDownIcon, PlusIcon, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useFieldArray, useForm, useFormState, useWatch, type FieldPath, type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";

import { FormAlert } from "@/components/shared/form-alert";
import { RadioCards } from "@/components/shared/form-controls";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field";
import { cn } from "@/lib/utils";

import { createTiersAction, updateTierAction } from "../actions";
import { MAX_NEW_TIERS, TIER_PRESETS, tierListSchema, type TierInput, type TierList, type TierListInput } from "../schemas";

type Form = UseFormReturn<TierListInput, unknown, TierList>;

type Props = {
  eventId: string;
  defaultValues: TierInput;
  // Editing an existing tier; without it the form adds one or more.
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
  const form: Form = useForm<TierListInput, unknown, TierList>({
    resolver: zodResolver(tierListSchema),
    defaultValues: { tiers: [defaultValues] },
    mode: "onTouched",
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "tiers" });
  const editing = Boolean(tierId);
  const back = `/organizer/events/${eventId}/tickets`;

  async function onSubmit() {
    setError(null);
    // The form's own text goes to the server, which parses it with the same schema. The parsed
    // values (numbers, kobo) would fail that second parse.
    const values = form.getValues();
    const result = tierId ? await updateTierAction(tierId, values.tiers[0]) : await createTiersAction(eventId, values);
    if (!result.ok) {
      for (const [field, messages] of Object.entries(result.error.fields ?? {})) {
        // Editing reports plain field names; adding reports full paths ("tiers.1.price").
        form.setError((tierId ? `tiers.0.${field}` : field) as FieldPath<TierListInput>, { message: messages[0] });
      }
      setError(result.error.message);
      return;
    }
    toast.success(tierId ? "Ticket type saved." : fields.length > 1 ? `${fields.length} ticket types added.` : "Ticket type added.");
    router.push(back);
    router.refresh();
  }

  const saving = form.formState.isSubmitting;
  const saveLabel = editing ? "Save ticket type" : fields.length > 1 ? `Save all ${fields.length}` : "Add ticket type";

  return (
    <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-6">
      <FormAlert message={error} />

      {fields.map((field, index) => (
        <TierFields
          key={field.id}
          form={form}
          index={index}
          editing={editing}
          hasPresaleCode={hasPresaleCode}
          sold={sold}
          timezoneLabel={timezoneLabel}
          onRemove={fields.length > 1 ? () => remove(index) : undefined}
        />
      ))}

      {!editing && fields.length < MAX_NEW_TIERS && (
        <Button type="button" variant="outline" className="self-start" onClick={() => append(defaultValues)}>
          <PlusIcon data-icon="inline-start" aria-hidden />
          Add another ticket type
        </Button>
      )}

      <div className="flex flex-wrap justify-end gap-3">
        <Button type="button" variant="outline" onClick={() => router.push(back)}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : saveLabel}
        </Button>
      </div>
    </form>
  );
}

type FieldsProps = {
  form: Form;
  index: number;
  editing: boolean;
  hasPresaleCode: boolean;
  sold: number;
  timezoneLabel: string;
  onRemove?: () => void;
};

// The fields that sit under "More options" when adding.
const MORE_FIELDS = ["description", "minPerOrder", "maxPerOrder", "salesStartDate", "salesStartTime", "salesEndDate", "salesEndTime", "presaleCode"] as const;

// One ticket type's fields. Adding shows each in its own box with the less-used fields folded away.
function TierFields({ form, index, editing, hasPresaleCode, sold, timezoneLabel, onRemove }: FieldsProps) {
  const name = <K extends keyof TierInput>(key: K) => `tiers.${index}.${key}` as const;
  const [moreOpen, setMoreOpen] = useState(false);
  const visibility = useWatch({ control: form.control, name: name("visibility") });
  const { errors } = useFormState({ control: form.control, name: `tiers.${index}` });
  const tierErrors = errors.tiers?.[index];
  // A mistake in a folded field must be visible.
  const showMore = editing || moreOpen || MORE_FIELDS.some((key) => tierErrors?.[key]);
  const headingId = `tier-${index}-heading`;

  return (
    <section aria-labelledby={editing ? undefined : headingId} className={cn("flex flex-col gap-6", !editing && "rounded-lg border p-4 sm:p-5")}>
      {!editing && (
        <div className="-mb-2 flex items-center justify-between gap-3">
          <h2 id={headingId} className="font-semibold">
            Ticket type {index + 1}
          </h2>
          {onRemove && (
            <Button type="button" variant="ghost" size="icon-sm" onClick={onRemove} aria-label={`Remove ticket type ${index + 1}`}>
              <XIcon aria-hidden />
            </Button>
          )}
        </div>
      )}

      {!editing && (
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
                  form.setValue(name("name"), preset.name, { shouldValidate: true });
                  form.setValue(name("ticketsPerUnit"), String(preset.ticketsPerUnit));
                  // A table is bought one at a time.
                  if (preset.ticketsPerUnit > 1) form.setValue(name("maxPerOrder"), "1");
                }}
              >
                {preset.name}
              </Button>
            ))}
          </div>
        </FieldSet>
      )}

      <FieldGroup>
        <FormField control={form.control} name={name("name")} label="Name" />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField control={form.control} name={name("price")} label="Price (₦)" description={sold > 0 ? "Fixed: tickets have sold." : "0 for free tickets."} />
          <FormField
            control={form.control}
            name={name("quantity")}
            label="How many to sell"
            description={sold > 0 ? `${sold.toLocaleString("en-NG")} sold so far.` : undefined}
          />
          <FormField
            control={form.control}
            name={name("ticketsPerUnit")}
            label="People per purchase"
            description={sold > 0 ? "Fixed: tickets have sold." : "1 for single tickets; 10 for a table of ten. Each person gets their own ticket."}
          />
        </div>
      </FieldGroup>

      {!editing && (
        <button
          type="button"
          onClick={() => setMoreOpen(!showMore)}
          aria-expanded={showMore}
          className="-mt-2 flex items-center gap-1 self-start text-sm font-medium text-primary hover:underline"
        >
          More options
          <ChevronDownIcon className={cn("size-4 transition-transform", showMore && "rotate-180")} aria-hidden />
        </button>
      )}

      {showMore && (
        <>
          <FieldGroup>
            <FormField
              control={form.control}
              name={name("description")}
              label="Description (optional)"
              description={'What\'s included, e.g. "Front rows and a welcome drink".'}
              multiline
            />
            <div className="grid grid-cols-2 gap-4 sm:max-w-sm">
              <FormField control={form.control} name={name("minPerOrder")} label="Min per order" />
              <FormField control={form.control} name={name("maxPerOrder")} label="Max per order" />
            </div>
          </FieldGroup>

          <FieldSet>
            <FieldLegend variant="label">When it&apos;s on sale (optional)</FieldLegend>
            <p className="-mt-1 text-sm text-muted-foreground">Leave blank to sell from now until the event ends. Times are {timezoneLabel}.</p>
            <div className="grid gap-4 sm:grid-cols-4">
              <FormField control={form.control} name={name("salesStartDate")} label="Starts" type="date" />
              <FormField control={form.control} name={name("salesStartTime")} label="at" type="time" />
              <FormField control={form.control} name={name("salesEndDate")} label="Ends" type="date" />
              <FormField control={form.control} name={name("salesEndTime")} label="at" type="time" />
            </div>
          </FieldSet>

          <FieldGroup>
            <RadioCards
              form={form}
              name={name("visibility")}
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
                name={name("presaleCode")}
                label={hasPresaleCode ? "New presale code (optional)" : "Presale code"}
                description={
                  hasPresaleCode ? "Leave blank to keep the current code. We can't show it: it's stored scrambled." : "Buyers type this to unlock the tickets. Not case-sensitive."
                }
              />
            )}
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" {...form.register(name("isTransferable"))} className="mt-0.5 size-4 shrink-0 accent-primary" />
              <span>
                <span className="font-medium">Buyers can transfer these tickets</span>
                <span className="block text-muted-foreground">Send them to someone else by email from their account.</span>
              </span>
            </label>
          </FieldGroup>
        </>
      )}
    </section>
  );
}
