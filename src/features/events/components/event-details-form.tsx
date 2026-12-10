"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useForm, useWatch, type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";

import { FormAlert } from "@/components/shared/form-alert";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";
import { REFUND_POLICIES } from "@/features/checkout/refund-policy";
import type { FeeSettings } from "@/features/checkout/settings";
import { EVENT_TIMEZONES } from "@/lib/dates";
import { STATES } from "@/lib/nigeria";
import { cn } from "@/lib/utils";

import { createEventDraftAction, updateEventDetailsAction } from "../actions";
import { AGE_LIMITS, DETAILS_STEPS, eventDetailsSchema, type EventDetails, type EventDetailsInput } from "../schemas";
import { FeeCalculator } from "./fee-calculator";

type Form = UseFormReturn<EventDetailsInput, unknown, EventDetails>;
type FieldName = keyof EventDetailsInput;

export const NEW_EVENT_DEFAULTS: EventDetailsInput = {
  title: "",
  categoryId: "",
  summary: "",
  description: "",
  startDate: "",
  startTime: "18:00",
  endDate: "",
  endTime: "22:00",
  timezone: "Africa/Lagos",
  format: "physical",
  venueName: "",
  address: "",
  city: "",
  state: "",
  mapLink: "",
  onlineUrl: "",
  feeBearer: "buyer",
  refundPolicy: "no_refunds",
  minAge: "",
};

type Props = {
  categories: { id: string; name: string }[];
  feeSettings: FeeSettings;
  defaultValues: EventDetailsInput;
  // Editing an existing event; without it the form creates a draft.
  eventId?: string;
};

// The event wizard's first four steps. Each "Next" checks only that step's fields; saving checks
// everything again on the server. Editing opens with every step reachable.
export function EventDetailsForm({ categories, feeSettings, defaultValues, eventId }: Props) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(eventId ? DETAILS_STEPS.length - 1 : 0);
  const [error, setError] = useState<string | null>(null);
  const form: Form = useForm<EventDetailsInput, unknown, EventDetails>({
    resolver: zodResolver(eventDetailsSchema),
    defaultValues,
    mode: "onTouched",
  });
  const last = step === DETAILS_STEPS.length - 1;

  function goTo(next: number) {
    setStep(next);
    setReached((current) => Math.max(current, next));
    // Keeps the step heading in view on phones, where the form is long.
    document.getElementById("wizard-steps")?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  async function next() {
    if (await form.trigger([...DETAILS_STEPS[step].fields])) goTo(step + 1);
  }

  async function onSubmit(values: EventDetails) {
    setError(null);
    const result = eventId ? await updateEventDetailsAction(eventId, values) : await createEventDraftAction(values);
    if (!result.ok) {
      const fields = Object.entries(result.error.fields ?? {});
      for (const [field, messages] of fields) form.setError(field as FieldName, { message: messages[0] });
      // Send the organizer to the first step with a problem.
      const firstBad = DETAILS_STEPS.findIndex((s) => s.fields.some((field) => fields.some(([name]) => name === field)));
      if (firstBad >= 0) setStep(firstBad);
      setError(result.error.message);
      return;
    }
    toast.success(eventId ? "Changes saved." : "Draft saved. Next, add your tickets.");
    const id = result.data?.id ?? eventId;
    router.push(`/organizer/events/${id}`);
    router.refresh();
  }

  return (
    <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-6">
      <ol id="wizard-steps" className="grid scroll-mt-4 grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Steps">
        {DETAILS_STEPS.map((s, index) => (
          <li key={s.title}>
            <button
              type="button"
              onClick={() => goTo(index)}
              disabled={index > reached}
              aria-current={index === step ? "step" : undefined}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm disabled:opacity-50",
                index === step ? "border-primary bg-primary/5 font-semibold" : "hover:bg-muted/50",
              )}
            >
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs">{index + 1}</span>
              {s.title}
            </button>
          </li>
        ))}
      </ol>

      <FormAlert message={error} />

      <div className="rounded-xl border p-4 sm:p-6">
        <h2 className="mb-6 text-xl font-semibold">{DETAILS_STEPS[step].title}</h2>
        {step === 0 && <BasicsStep form={form} categories={categories} />}
        {step === 1 && <DateStep form={form} />}
        {step === 2 && <LocationStep form={form} />}
        {step === 3 && <PoliciesStep form={form} feeSettings={feeSettings} />}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="outline" onClick={() => goTo(step - 1)} disabled={step === 0}>
          Back
        </Button>
        <div className="flex gap-3">
          {eventId && !last && (
            <Button type="submit" variant="outline" disabled={form.formState.isSubmitting}>
              Save changes
            </Button>
          )}
          {last ? (
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? "Saving…" : eventId ? "Save changes" : "Save draft"}
            </Button>
          ) : (
            <Button type="button" onClick={next}>
              Next
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}

function BasicsStep({ form, categories }: { form: Form; categories: Props["categories"] }) {
  return (
    <FieldGroup>
      <FormField control={form.control} name="title" label="Event name" />
      <SelectField form={form} name="categoryId" label="Category">
        <option value="">Choose a category</option>
        {categories.map((category) => (
          <option key={category.id} value={category.id}>
            {category.name}
          </option>
        ))}
      </SelectField>
      <FormField
        control={form.control}
        name="summary"
        label="Short description"
        description="One or two sentences. Shown on event cards and in search results."
        multiline
      />
      <FormField
        control={form.control}
        name="description"
        label="Full description"
        description="What happens, who's performing, what to bring. Shown on the event page."
        multiline
      />
    </FieldGroup>
  );
}

function DateStep({ form }: { form: Form }) {
  return (
    <FieldGroup>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField control={form.control} name="startDate" label="Start date" type="date" />
        <FormField control={form.control} name="startTime" label="Start time" type="time" />
        <FormField control={form.control} name="endDate" label="End date" type="date" />
        <FormField control={form.control} name="endTime" label="End time" type="time" />
      </div>
      <SelectField form={form} name="timezone" label="Timezone" hint="Times are shown to attendees in this timezone.">
        {EVENT_TIMEZONES.map((zone) => (
          <option key={zone.value} value={zone.value}>
            {zone.label}
          </option>
        ))}
      </SelectField>
      <p className="text-sm text-muted-foreground">
        Happens every week? Set up the first date and its tickets. From the event&apos;s page you can then copy it to the
        following weeks, tickets included.
      </p>
    </FieldGroup>
  );
}

function LocationStep({ form }: { form: Form }) {
  const format = useWatch({ control: form.control, name: "format" });
  return (
    <FieldGroup>
      <RadioCards
        form={form}
        name="format"
        legend="Where is it?"
        options={[
          { value: "physical", title: "In person", detail: "At a venue." },
          { value: "online", title: "Online", detail: "A livestream or video call." },
        ]}
      />
      {format === "physical" ? (
        <>
          <FormField control={form.control} name="venueName" label="Venue name" />
          <FormField control={form.control} name="address" label="Street address" autoComplete="street-address" />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField control={form.control} name="city" label="City" autoComplete="address-level2" />
            <SelectField form={form} name="state" label="State">
              <option value="">Choose a state</option>
              {STATES.map((state) => (
                <option key={state} value={state}>
                  {state}
                </option>
              ))}
            </SelectField>
          </div>
          <FormField
            control={form.control}
            name="mapLink"
            label="Google Maps link (optional)"
            type="url"
            description="Puts an exact pin on the map. Open the venue in Google Maps and copy the link from the address bar."
          />
        </>
      ) : (
        <FormField
          control={form.control}
          name="onlineUrl"
          label="Link to join"
          type="url"
          description="Only people with tickets see this link."
        />
      )}
    </FieldGroup>
  );
}

function PoliciesStep({ form, feeSettings }: { form: Form; feeSettings: FeeSettings }) {
  const feeBearer = useWatch({ control: form.control, name: "feeBearer" });
  return (
    <FieldGroup>
      <RadioCards
        form={form}
        name="feeBearer"
        legend="Who pays the CronTicket fee?"
        options={[
          { value: "buyer", title: "Buyers pay it", detail: "Added to the ticket price at checkout." },
          { value: "organizer", title: "I pay it", detail: "Buyers pay the ticket price; the fee comes out of your share." },
        ]}
      />
      <FeeCalculator settings={feeSettings} feeBearer={feeBearer} />
      <RadioCards
        form={form}
        name="refundPolicy"
        legend="Refund policy"
        options={Object.entries(REFUND_POLICIES).map(([value, policy]) => ({ value, title: policy.title, detail: policy.detail }))}
      />
      <SelectField form={form} name="minAge" label="Age limit" hint="Shown on the event page and on tickets.">
        <option value="">No age limit</option>
        {AGE_LIMITS.map((age) => (
          <option key={age} value={age}>
            {age}+ only
          </option>
        ))}
      </SelectField>
    </FieldGroup>
  );
}

function SelectField({ form, name, label, hint, children }: { form: Form; name: FieldName; label: string; hint?: string; children: ReactNode }) {
  const error = form.formState.errors[name]?.message;
  const describedBy = error ? `${name}-error` : hint ? `${name}-hint` : undefined;
  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={name}>{label}</FieldLabel>
      <NativeSelect id={name} aria-invalid={Boolean(error)} aria-describedby={describedBy} {...form.register(name)}>
        {children}
      </NativeSelect>
      {hint && !error && <FieldDescription id={`${name}-hint`}>{hint}</FieldDescription>}
      {error && <FieldError id={`${name}-error`}>{error}</FieldError>}
    </Field>
  );
}

function RadioCards({
  form,
  name,
  legend,
  options,
}: {
  form: Form;
  name: FieldName;
  legend: string;
  options: { value: string; title: string; detail: string }[];
}) {
  return (
    <FieldSet>
      <FieldLegend variant="label">{legend}</FieldLegend>
      <div className="grid gap-3 sm:grid-cols-2">
        {options.map((option) => (
          <label
            key={option.value}
            className="flex cursor-pointer gap-3 rounded-lg border p-3 text-sm has-checked:border-primary has-checked:bg-primary/5"
          >
            <input type="radio" value={option.value} {...form.register(name)} className="mt-0.5 size-4 shrink-0 accent-primary" />
            <span className="flex flex-col gap-0.5">
              <span className="font-medium">{option.title}</span>
              <span className="text-muted-foreground">{option.detail}</span>
            </span>
          </label>
        ))}
      </div>
    </FieldSet>
  );
}
