"use client";

import { LockIcon, ShieldCheckIcon } from "lucide-react";
import { useActionState } from "react";

import { FormAlert } from "@/components/shared/form-alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { FieldErrors } from "@/lib/errors";

import { startCheckoutAction } from "../actions";

type Props = {
  reservationId: string;
  promoCode: string | null;
  payLabel: string;
  free: boolean;
  defaults: BuyerDetails;
};

type BuyerDetails = { buyerName: string; buyerEmail: string; buyerPhone: string };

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
      <BuyerFields fields={error?.fields} values={state?.values} defaults={defaults} />

      <Button type="submit" size="lg" className="h-12 text-base" disabled={pending}>
        {!free && <LockIcon aria-hidden />}
        {pending ? (free ? "Booking…" : "Opening secure payment…") : payLabel}
      </Button>
      {!free && <PaystackNote />}
    </form>
  );
}

// The name, email and phone inputs, shared with the embed's checkout.
export function BuyerFields({ fields, values, defaults }: { fields?: FieldErrors; values?: Record<string, string>; defaults: BuyerDetails }) {
  return FIELDS.map((field) => {
    const message = fields?.[field.name]?.[0];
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
          defaultValue={values?.[field.name] ?? defaults[field.name]}
          aria-invalid={Boolean(message)}
          aria-describedby={describedBy}
          className="h-10"
        />
        {message ? (
          <FieldError id={`${field.name}-error`}>{message}</FieldError>
        ) : (
          field.hint && <FieldDescription id={`${field.name}-hint`}>{field.hint}</FieldDescription>
        )}
      </Field>
    );
  });
}

export function PaystackNote() {
  return (
    <p className="flex items-start justify-center gap-2 text-center text-xs text-muted-foreground">
      <ShieldCheckIcon className="size-4 shrink-0 text-primary" aria-hidden />
      <span>
        Secure payment by Paystack. You&apos;ll pay on their page by card, bank transfer or USSD.
      </span>
    </p>
  );
}
