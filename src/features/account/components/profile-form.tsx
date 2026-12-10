"use client";

import { useActionState } from "react";

import { FormAlert } from "@/components/shared/form-alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

import { updateProfileAction } from "../actions";

export function ProfileForm({ name, phone }: { name: string; phone: string | null }) {
  const [state, formAction, pending] = useActionState(updateProfileAction, null);
  const error = state && !state.result.ok ? state.result.error : null;
  const nameError = error?.fields?.name?.[0];
  const phoneError = error?.fields?.phone?.[0];
  const saved = state?.result.ok === true;

  return (
    <form action={formAction}>
      <FieldGroup>
        <FormAlert message={error && !error.fields ? error.message : null} />
        <Field data-invalid={Boolean(nameError)}>
          <FieldLabel htmlFor="name">Full name</FieldLabel>
          <Input
            id="name"
            name="name"
            autoComplete="name"
            required
            maxLength={100}
            defaultValue={state?.name ?? name}
            aria-invalid={Boolean(nameError)}
            aria-describedby={nameError ? "name-error" : undefined}
            className="h-10"
          />
          {nameError && <FieldError id="name-error">{nameError}</FieldError>}
        </Field>
        <Field data-invalid={Boolean(phoneError)}>
          <FieldLabel htmlFor="phone">Phone number</FieldLabel>
          <Input
            id="phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            maxLength={20}
            defaultValue={state?.phone ?? phone ?? ""}
            aria-invalid={Boolean(phoneError)}
            aria-describedby={phoneError ? "phone-error" : "phone-hint"}
            className="h-10"
          />
          {phoneError ? (
            <FieldError id="phone-error">{phoneError}</FieldError>
          ) : (
            <FieldDescription id="phone-hint">Optional. Filled in for you at checkout.</FieldDescription>
          )}
        </Field>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save changes"}
          </Button>
          <p role="status" className="text-sm text-muted-foreground">
            {saved && !pending ? "Saved." : ""}
          </p>
        </div>
      </FieldGroup>
    </form>
  );
}
