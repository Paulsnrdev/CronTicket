"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { useConfirm } from "@/components/shared/confirm-dialog";
import { FormAlert } from "@/components/shared/form-alert";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";

import { decideEventAction } from "../actions";

const schema = z.object({ reason: z.string().trim().min(10, "Explain what needs to change, in a sentence or two.").max(1000) });
type Values = z.input<typeof schema>;

const COPY = {
  reject: { button: "Reject", pending: "Rejecting…", confirm: "Reject this event? The organizer is emailed your note.", done: "Rejected. The organizer has been told." },
  suspend: {
    button: "Suspend event",
    pending: "Suspending…",
    confirm: "Suspend this event? It disappears from CronTicket and sales stop. Tickets already sold stay valid.",
    done: "Suspended. The organizer has been told.",
  },
} as const;

// Rejecting or suspending an event: the reason goes to the organizer by email and on their event page.
export function ReasonForm({ eventId, action }: { eventId: string; action: "reject" | "suspend" }) {
  const [error, setError] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { reason: "" } });
  const copy = COPY[action];

  async function onSubmit(values: Values) {
    if (!(await confirm(copy.confirm))) return;
    setError(null);
    const result = await decideEventAction(eventId, { action, reason: values.reason });
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    toast.success(copy.done);
    form.reset();
  }

  return (
    <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-3">
      <FormAlert message={error} />
      <FormField control={form.control} name="reason" label="Note to the organizer" multiline description="They'll see this in an email and on their event page." />
      <Button type="submit" variant="destructive" className="self-start" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? copy.pending : copy.button}
      </Button>
      {dialog}
    </form>
  );
}
