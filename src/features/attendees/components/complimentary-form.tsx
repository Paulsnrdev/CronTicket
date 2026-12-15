"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { FormAlert } from "@/components/shared/form-alert";
import { SelectField } from "@/components/shared/form-controls";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";

import { issueComplimentaryAction } from "../actions";
import { complimentarySchema, type Complimentary, type ComplimentaryInput } from "../schemas";

type Props = {
  eventId: string;
  tiers: { id: string; name: string; left: number; ticketsPerUnit: number }[];
};

export function ComplimentaryForm({ eventId, tiers }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<ComplimentaryInput, unknown, Complimentary>({
    resolver: zodResolver(complimentarySchema),
    defaultValues: { tierId: tiers[0]?.id ?? "", quantity: "1", name: "", email: "" },
    mode: "onTouched",
  });
  const back = `/organizer/events/${eventId}/attendees`;

  async function onSubmit(values: Complimentary) {
    setError(null);
    // The form's own text goes to the server, which parses it with the same schema.
    const result = await issueComplimentaryAction(eventId, form.getValues());
    if (!result.ok) {
      for (const [field, messages] of Object.entries(result.error.fields ?? {})) {
        form.setError(field as keyof ComplimentaryInput, { message: messages[0] });
      }
      setError(result.error.message);
      return;
    }
    toast.success(`Sent to ${values.email}. Order ${result.data.reference}.`);
    router.push(back);
  }

  return (
    <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-6">
      <FormAlert message={error} />
      <FieldGroup>
        <SelectField form={form} name="tierId" label="Ticket type" hint="Hidden types work too, e.g. a Guest List type kept off the event page.">
          {tiers.map((tier) => (
            <option key={tier.id} value={tier.id} disabled={tier.left === 0}>
              {tier.name} ({tier.left.toLocaleString("en-NG")} left{tier.ticketsPerUnit > 1 ? `, ${tier.ticketsPerUnit} people each` : ""})
            </option>
          ))}
        </SelectField>
        <FormField control={form.control} name="quantity" label="How many" description="Up to 20 at a time. Each person gets their own QR code." />
        <FormField control={form.control} name="name" label="Their name" autoComplete="off" />
        <FormField
          control={form.control}
          name="email"
          label="Their email"
          type="email"
          autoComplete="off"
          description="We email the tickets here. They show in their account if they sign up with this email."
        />
      </FieldGroup>
      <div className="flex flex-wrap justify-end gap-3">
        <Button type="button" variant="outline" onClick={() => router.push(back)}>
          Cancel
        </Button>
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? "Sending…" : "Send tickets"}
        </Button>
      </div>
    </form>
  );
}
