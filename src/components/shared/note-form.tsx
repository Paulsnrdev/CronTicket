"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState, type ComponentProps } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { useConfirm } from "@/components/shared/confirm-dialog";
import { FormAlert } from "@/components/shared/form-alert";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import type { Result } from "@/lib/result";

type Props = {
  // A server action with its other arguments already bound; it validates the note again.
  action: (values: { note: string }) => Promise<Result<unknown>>;
  label: string;
  description?: string;
  // The client-side minimum, matching the server's schema.
  minLength: number;
  minMessage: string;
  submitLabel: string;
  pendingLabel: string;
  confirm?: string;
  success: string;
  variant?: ComponentProps<typeof Button>["variant"];
};

// One free-text note and a submit button: a reason for the audit log, a note to a buyer.
export function NoteForm({ action, label, description, minLength, minMessage, submitLabel, pendingLabel, confirm, success, variant }: Props) {
  const [error, setError] = useState<string | null>(null);
  const { confirm: ask, dialog } = useConfirm();
  const schema = z.object({ note: z.string().trim().min(minLength, minMessage).max(1000) });
  const form = useForm<{ note: string }>({ resolver: zodResolver(schema), defaultValues: { note: "" } });

  async function onSubmit(values: { note: string }) {
    if (confirm && !(await ask(confirm))) return;
    setError(null);
    const result = await action(values);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    toast.success(success);
    form.reset();
  }

  return (
    <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-3">
      <FormAlert message={error} />
      <FormField control={form.control} name="note" label={label} description={description} multiline />
      <Button type="submit" variant={variant} size="sm" className="self-start" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? pendingLabel : submitLabel}
      </Button>
      {dialog}
    </form>
  );
}
