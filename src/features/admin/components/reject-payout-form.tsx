"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";

import { useConfirm } from "@/components/shared/confirm-dialog";
import { FormAlert } from "@/components/shared/form-alert";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";

import { rejectPayoutAction } from "../actions";
import { payoutRejectSchema } from "../schemas";

type Values = z.input<typeof payoutRejectSchema>;

// Rejecting a payout: the reason goes to the organizer, and the money back to their balance.
export function RejectPayoutForm({ payoutId }: { payoutId: string }) {
  const [error, setError] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  const form = useForm<Values>({ resolver: zodResolver(payoutRejectSchema), defaultValues: { reason: "" } });

  async function onSubmit(values: Values) {
    if (!(await confirm("Reject this payout? The money goes back to the organizer's balance and they're emailed your note."))) return;
    setError(null);
    const result = await rejectPayoutAction(payoutId, values);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    toast.success("Rejected. The organizer has been told.");
  }

  return (
    <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-3">
      <FormAlert message={error} />
      <FormField control={form.control} name="reason" label="Note to the organizer" multiline />
      <Button type="submit" variant="destructive" size="sm" className="self-start" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? "Rejecting…" : "Reject payout"}
      </Button>
      {dialog}
    </form>
  );
}
