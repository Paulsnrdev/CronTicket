"use client";

import { useActionState } from "react";

import { FormAlert } from "@/components/shared/form-alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

import { subscribeAction } from "../actions";

// Unlike the other forms this one skips React Hook Form + Zod: it sits on the homepage, where
// those libraries would add ~50 KB of JavaScript for one email field. The browser checks the
// format (type="email"), the server action validates for real.
export function NewsletterForm() {
  const [result, formAction, pending] = useActionState(subscribeAction, null);

  if (result?.ok) {
    return <FormAlert tone="success" message="Almost there. Check your inbox and confirm your subscription." />;
  }

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <FormAlert message={result && !result.ok ? result.error.message : null} />
      <Field>
        <FieldLabel htmlFor="newsletter-email" className="sr-only">
          Email address
        </FieldLabel>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id="newsletter-email"
            name="email"
            type="email"
            required
            maxLength={254}
            autoComplete="email"
            placeholder="you@example.com"
            className="h-10 bg-background"
          />
          <Button type="submit" size="lg" className="h-10 px-5" disabled={pending}>
            {pending ? "Subscribing…" : "Subscribe"}
          </Button>
        </div>
      </Field>
    </form>
  );
}
