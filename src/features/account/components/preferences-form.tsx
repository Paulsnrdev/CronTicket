"use client";

import { useActionState } from "react";

import { FormAlert } from "@/components/shared/form-alert";
import { Button } from "@/components/ui/button";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import type { NotificationPrefs } from "@/db/schema";

import { updatePreferencesAction } from "../actions";

const OPTIONS = [
  { name: "reminders", label: "Event reminders", description: "An email the day before an event you have tickets for." },
  { name: "marketing", label: "News and offers", description: "Occasional emails about events we think you'll like." },
  { name: "inApp", label: "Notifications in CronTicket", description: "Tickets sent to you, transfers accepted and other updates." },
] as const;

export function PreferencesForm({ prefs }: { prefs: NotificationPrefs }) {
  const [state, formAction, pending] = useActionState(updatePreferencesAction, null);
  const error = state && !state.result.ok ? state.result.error.message : null;
  const values = { reminders: prefs.email.reminders, marketing: prefs.email.marketing, inApp: prefs.inApp };

  return (
    <form action={formAction}>
      <FieldGroup>
        <FormAlert message={error} />
        {OPTIONS.map(({ name, label, description }) => (
          <Field key={name} orientation="horizontal">
            <input
              id={name}
              name={name}
              type="checkbox"
              defaultChecked={values[name]}
              aria-describedby={`${name}-hint`}
              className="mt-0.5 size-4 shrink-0 accent-primary"
            />
            <FieldContent>
              <FieldLabel htmlFor={name}>{label}</FieldLabel>
              <FieldDescription id={`${name}-hint`}>{description}</FieldDescription>
            </FieldContent>
          </Field>
        ))}
        <p className="text-sm text-muted-foreground">
          We always email receipts, tickets and anything about your account.
        </p>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save preferences"}
          </Button>
          <p role="status" className="text-sm text-muted-foreground">
            {state?.result.ok && !pending ? "Saved." : ""}
          </p>
        </div>
      </FieldGroup>
    </form>
  );
}
