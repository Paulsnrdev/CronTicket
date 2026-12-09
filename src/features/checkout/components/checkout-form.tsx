"use client";

import { LockIcon } from "lucide-react";
import { useActionState } from "react";

import { FormAlert } from "@/components/shared/form-alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

import { startCheckoutAction } from "../actions";

type Props = {
  reservationId: string;
  promoCode: string | null;
  payLabel: string;
  free: boolean;
  defaults: { buyerName: string; buyerEmail: string };
};

const FIELDS = [
  { name: "buyerName", label: "Full name", type: "text", autoComplete: "name", hint: null },
  { name: "buyerEmail", label: "Email", type: "email", autoComplete: "email", hint: "Your tickets are sent here." },
  { name: "buyerPhone", label: "Phone number", type: "tel", autoComplete: "tel", hint: "For event updates from the organizer." },
] as const;

// Buyer details, then off to Paystack. Plain inputs and a server action (no validation library),
// so it works before JavaScript loads; the browser checks formats, the server checks for real.
export function CheckoutForm({ reservationId, promoCode, payLabel, free, defaults }: Props) {
  const [state, formAction, pending] = useActionState(startCheckoutAction, null);
  const error = state && !state.result.ok ? state.result.error : null;

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <input type="hidden" name="reservationId" value={reservationId} />
      {promoCode && <input type="hidden" name="promoCode" value={promoCode} />}
      <FormAlert message={error?.message ?? null} />

      {FIELDS.map((field) => {
        const message = error?.fields?.[field.name]?.[0];
        const describedBy = message ? `${field.name}-error` : field.hint ? `${field.name}-hint` : undefined;
        return (
          <Field key={field.name} data-invalid={Boolean(message)}>
            <FieldLabel htmlFor={field.name}>{field.label}</FieldLabel>
            <Input
              id={field.name}
              name={field.name}
              type={field.type}
              autoComplete={field.autoComplete}
              required
              maxLength={field.name === "buyerEmail" ? 254 : 100}
              defaultValue={state?.values[field.name] ?? (field.name === "buyerPhone" ? "" : defaults[field.name])}
              aria-invalid={Boolean(message)}
              aria-describedby={describedBy}
              className="h-10"
            />
            {message ? (
              <FieldError id={`${field.name}-error`}>{message}</FieldError>
            ) : (
              field.hint && (
                <FieldDescription id={`${field.name}-hint`}>{field.hint}</FieldDescription>
              )
            )}
          </Field>
        );
      })}

      <Button type="submit" size="lg" className="h-11" disabled={pending}>
        {!free && <LockIcon aria-hidden />}
        {pending ? (free ? "Booking…" : "Opening secure payment…") : payLabel}
      </Button>
      {!free && (
        <p className="text-center text-xs text-muted-foreground">
          You&apos;ll pay on Paystack&apos;s secure page by card, bank transfer or USSD.
        </p>
      )}
    </form>
  );
}
