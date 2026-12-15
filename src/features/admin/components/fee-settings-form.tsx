"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { useConfirm } from "@/components/shared/confirm-dialog";
import { FormAlert } from "@/components/shared/form-alert";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";

import { updateFeeSettingsAction } from "../actions";
import { feeSettingsSchema, type FeeSettingsInput, type FeeSettingsValues } from "../schemas";

export function FeeSettingsForm({ defaults }: { defaults: FeeSettingsInput }) {
  const [error, setError] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  const form = useForm<FeeSettingsInput, unknown, FeeSettingsValues>({ resolver: zodResolver(feeSettingsSchema), defaultValues: defaults, mode: "onTouched" });

  async function onSubmit() {
    if (!(await confirm("Save these settings? New checkouts use the commission at once, on every event.", { label: "Save settings", destructive: false }))) return;
    setError(null);
    // The form's own text goes to the server, which parses it with the same schema.
    const result = await updateFeeSettingsAction(form.getValues());
    if (!result.ok) {
      for (const [field, messages] of Object.entries(result.error.fields ?? {})) {
        form.setError(field as keyof FeeSettingsInput, { message: messages[0] });
      }
      setError(result.error.message);
      return;
    }
    toast.success("Settings saved.");
    form.reset(form.getValues());
  }

  return (
    <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      <FormAlert message={error} />
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField control={form.control} name="commissionPercent" label="Commission (%)" description="Of the ticket price after discounts." />
        <FormField control={form.control} name="commissionFlat" label="Plus, per paid ticket (₦)" description="Added to the percentage." />
        <FormField control={form.control} name="settlementDays" label="Settlement (business days)" description="Before a sale can be paid out." />
      </div>
      <Button type="submit" className="self-start" disabled={form.formState.isSubmitting || !form.formState.isDirty}>
        {form.formState.isSubmitting ? "Saving…" : "Save settings"}
      </Button>
      {dialog}
    </form>
  );
}
