"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { FormAlert } from "@/components/shared/form-alert";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";

import { registerOrganizerAction } from "../actions";
import { organizerRegistrationSchema, type OrganizerRegistrationInput } from "../schemas";

export function OrganizerRegistrationForm({ defaultEmail }: { defaultEmail: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  const form = useForm<OrganizerRegistrationInput>({
    resolver: zodResolver(organizerRegistrationSchema),
    defaultValues: { displayName: "", businessName: "", email: defaultEmail, phone: "", description: "" },
  });

  async function onSubmit(values: OrganizerRegistrationInput) {
    setError(null);
    const result = await registerOrganizerAction(values);
    if (!result.ok) {
      for (const [field, messages] of Object.entries(result.error.fields ?? {})) {
        form.setError(field as keyof OrganizerRegistrationInput, { message: messages[0] });
      }
      setError(result.error.message);
      return;
    }
    toast.success("You're set up as an organizer.");
    router.replace("/organizer");
    router.refresh();
  }

  // POST so a submit before hydration never puts fields (passwords) in the URL or logs.
  return (
    <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <FormAlert message={error} />
        <FormField
          control={form.control}
          name="displayName"
          label="Organizer name"
          description="Shown on your events and public profile."
          autoComplete="organization"
        />
        <FormField
          control={form.control}
          name="businessName"
          label="Registered business name (optional)"
          description="As on your CAC certificate, if you have one."
        />
        <FormField
          control={form.control}
          name="email"
          label="Contact email"
          type="email"
          autoComplete="email"
          description="Where attendees and CronTicket can reach you."
        />
        <FormField control={form.control} name="phone" label="Phone number" type="tel" autoComplete="tel" />
        <FormField
          control={form.control}
          name="description"
          label="About you (optional)"
          description="A few lines about the events you run."
          multiline
        />
        <Button type="submit" size="lg" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? "Setting up…" : "Become an organizer"}
        </Button>
      </FieldGroup>
    </form>
  );
}
