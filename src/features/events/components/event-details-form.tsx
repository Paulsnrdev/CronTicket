"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CheckIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useForm, useWatch, type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";

import { FormAlert } from "@/components/shared/form-alert";
import { RadioCards, SelectField } from "@/components/shared/form-controls";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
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
  // A live event with sales: the date, place and policies are shown but can't change.
  locked?: boolean;
  // The wizard step to open on, e.g. "Fees and policies" from the event page's Change link.
  initialStep?: number;
};

// The event wizard's first four steps. Each "Next" checks only that step's fields; saving checks
// everything again on the server. Editing opens with every step reachable.
export function EventDetailsForm({ categories, feeSettings, defaultValues, eventId, locked = false, initialStep = 0 }: Props) {
  const router = useRouter();
  const [step, setStep] = useState(initialStep);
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
      <div id="wizard-steps" className="flex scroll-mt-24 flex-col gap-4">
        {/* Progress through the steps, so the organizer sees how far they are at a glance. */}
        <div className="h-1 overflow-hidden rounded-full bg-foreground/10" aria-hidden>
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out"
            style={{ width: `${((step + 1) / DETAILS_STEPS.length) * 100}%` }}
          />
        </div>
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Steps">
          {DETAILS_STEPS.map((s, index) => (
            <li key={s.title}>
              <button
                type="button"
                onClick={() => goTo(index)}
                disabled={index > reached}
                aria-current={index === step ? "step" : undefined}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left text-sm transition-colors disabled:opacity-45",
                  index === step ? "font-semibold" : "text-muted-foreground enabled:hover:text-foreground",
                )}
              >
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                    index === step
                      ? "bg-primary text-primary-foreground"
                      : index < reached || index < step
                        ? "bg-foreground text-background"
                        : "border border-foreground/20",
                  )}
                >
                  {index < step ? <CheckIcon className="size-3.5" aria-label="Done" /> : index + 1}
                </span>
                {s.title}
              </button>
            </li>
          ))}
        </ol>
      </div>

      <FormAlert message={error} />

      <div className="panel p-5 sm:p-8">
        <p className="eyebrow mb-2 text-muted-foreground">
          Step {step + 1} of {DETAILS_STEPS.length}
        </p>
        <h2 className="mb-8 text-2xl font-semibold">{DETAILS_STEPS[step].title}</h2>
        {step === 0 && <BasicsStep form={form} categories={categories} />}
        {step === 1 && (locked ? <LockedDate values={defaultValues} /> : <DateStep form={form} />)}
        {step === 2 && <LocationStep form={form} locked={locked} />}
        {step === 3 && (locked ? <LockedPolicies values={defaultValues} /> : <PoliciesStep form={form} feeSettings={feeSettings} />)}
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t bg-background px-4 py-3 sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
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

function LocationStep({ form, locked }: { form: Form; locked: boolean }) {
  const format = useWatch({ control: form.control, name: "format" });
  const values = form.getValues();
  return (
    <FieldGroup>
      {locked && (
        <Fixed>
          {format === "online" ? "Online event." : `In person, in ${values.city}, ${values.state}.`} The venue name, address,
          map pin and joining link can still be corrected.
        </Fixed>
      )}
      {!locked && <RadioCards
        form={form}
        name="format"
        legend="Where is it?"
        options={[
          { value: "physical", title: "In person", detail: "At a venue." },
          { value: "online", title: "Online", detail: "A livestream or video call." },
        ]}
      />}
      {format === "physical" ? (
        <>
          <FormField control={form.control} name="venueName" label="Venue name" />
          <FormField control={form.control} name="address" label="Street address" autoComplete="street-address" />
          {!locked && <div className="grid gap-4 sm:grid-cols-2">
            <FormField control={form.control} name="city" label="City" autoComplete="address-level2" />
            <SelectField form={form} name="state" label="State">
              <option value="">Choose a state</option>
              {STATES.map((state) => (
                <option key={state} value={state}>
                  {state}
                </option>
              ))}
            </SelectField>
          </div>}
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

function Fixed({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg bg-muted/50 p-4 text-sm">
      <p className="font-medium">Fixed: tickets have sold</p>
      <p className="mt-1 text-muted-foreground">{children}</p>
    </div>
  );
}

function LockedDate({ values }: { values: EventDetailsInput }) {
  const zone = EVENT_TIMEZONES.find((z) => z.value === values.timezone)?.label ?? values.timezone;
  return (
    <Fixed>
      Starts {values.startDate} at {values.startTime}, ends {values.endDate} at {values.endTime} ({zone}). To move the event,
      contact support: buyers have to be told.
    </Fixed>
  );
}

function LockedPolicies({ values }: { values: EventDetailsInput }) {
  return (
    <Fixed>
      {values.feeBearer === "buyer" ? "Buyers pay the CronTicket fee." : "You pay the CronTicket fee."}{" "}
      {REFUND_POLICIES[values.refundPolicy].title}. {values.minAge ? `${values.minAge}+ only.` : "No age limit."}
    </Fixed>
  );
}
