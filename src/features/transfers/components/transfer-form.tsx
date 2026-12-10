"use client";

import { SendIcon } from "lucide-react";
import { useActionState } from "react";

import { FormAlert } from "@/components/shared/form-alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

import { startTransferAction } from "../actions";

export function TransferForm({ ticketId }: { ticketId: string }) {
  const [state, formAction, pending] = useActionState(startTransferAction, null);
  const error = state && !state.result.ok ? state.result.error : null;
  const message = error?.fields?.toEmail?.[0];

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="ticketId" value={ticketId} />
      <FormAlert message={error && !message ? error.message : null} />
      <Field data-invalid={Boolean(message)}>
        <FieldLabel htmlFor="toEmail">Their email</FieldLabel>
        <Input
          id="toEmail"
          name="toEmail"
          type="email"
          autoComplete="off"
          required
          maxLength={254}
          defaultValue={state?.toEmail}
          aria-invalid={Boolean(message)}
          aria-describedby={message ? "toEmail-error" : "toEmail-hint"}
          className="h-10"
        />
        {message ? (
          <FieldError id="toEmail-error">{message}</FieldError>
        ) : (
          <FieldDescription id="toEmail-hint">
            We email them a link. Your ticket keeps working until they accept; then it&apos;s theirs and your copy stops working.
          </FieldDescription>
        )}
      </Field>
      <Button type="submit" disabled={pending} className="self-start">
        <SendIcon aria-hidden />
        {pending ? "Sending…" : "Send ticket"}
      </Button>
    </form>
  );
}
