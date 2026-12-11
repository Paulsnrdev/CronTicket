"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { FormAlert } from "@/components/shared/form-alert";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";

import { inviteScannerAction } from "../actions";
import { inviteScannerSchema, type InviteScannerInput } from "../schemas";

export function InviteForm({ eventId }: { eventId: string }) {
  const [error, setError] = useState<string | null>(null);
  const form = useForm<InviteScannerInput>({ resolver: zodResolver(inviteScannerSchema), defaultValues: { email: "" } });

  async function onSubmit(values: InviteScannerInput) {
    setError(null);
    const result = await inviteScannerAction(eventId, values);
    if (!result.ok) {
      const [message] = result.error.fields?.email ?? [];
      if (message) form.setError("email", { message });
      setError(result.error.message);
      return;
    }
    toast.success(`Invitation sent to ${values.email}.`);
    form.reset();
  }

  return (
    <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      <FormAlert message={error} />
      <FormField
        control={form.control}
        name="email"
        label="Email"
        type="email"
        autoComplete="off"
        description="They'll get a link to accept, and need a CronTicket account with this email."
      />
      <Button type="submit" className="self-start" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? "Sending…" : "Send invitation"}
      </Button>
    </form>
  );
}
