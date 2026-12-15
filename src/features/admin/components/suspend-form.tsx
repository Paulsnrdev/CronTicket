"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { useConfirm } from "@/components/shared/confirm-dialog";
import { FormAlert } from "@/components/shared/form-alert";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";

import { suspendUserAction } from "../actions";
import { suspendSchema, type SuspendInput } from "../schemas";

export function SuspendForm({ userId, name }: { userId: string; name: string }) {
  const [error, setError] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  const form = useForm<SuspendInput>({ resolver: zodResolver(suspendSchema), defaultValues: { reason: "" } });

  async function onSubmit(values: SuspendInput) {
    if (!(await confirm(`Suspend ${name}? They're signed out everywhere and can't sign in until reactivated.`))) return;
    setError(null);
    const result = await suspendUserAction(userId, values);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    toast.success(`${name} is suspended.`);
    form.reset();
  }

  return (
    <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-3">
      <FormAlert message={error} />
      <FormField control={form.control} name="reason" label="Reason" multiline description="Kept in the audit log. Not shown to the user." />
      <Button type="submit" variant="destructive" className="self-start" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? "Suspending…" : "Suspend account"}
      </Button>
      {dialog}
    </form>
  );
}
