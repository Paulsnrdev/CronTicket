"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { FormAlert } from "@/components/shared/form-alert";
import { SelectField } from "@/components/shared/form-controls";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";

import { requestPayoutAction } from "../actions";
import { payoutRequestSchema, type PayoutRequest, type PayoutRequestInput } from "../schemas";

type Props = {
  availableMinor: number;
  accounts: { id: string; label: string; ready: boolean }[];
  defaultAccountId: string;
};

export function PayoutForm({ availableMinor, accounts, defaultAccountId }: Props) {
  const [error, setError] = useState<string | null>(null);
  const form = useForm<PayoutRequestInput, unknown, PayoutRequest>({
    resolver: zodResolver(payoutRequestSchema),
    defaultValues: { accountId: defaultAccountId, amount: String(Math.floor(availableMinor / 100)) },
    mode: "onTouched",
  });

  async function onSubmit(values: PayoutRequest) {
    setError(null);
    const result = await requestPayoutAction({ accountId: values.accountId, amount: String(values.amountMinor / 100) });
    if (!result.ok) {
      for (const [field, messages] of Object.entries(result.error.fields ?? {})) {
        form.setError(field as keyof PayoutRequestInput, { message: messages[0] });
      }
      setError(result.error.message);
      return;
    }
    toast.success(`Payout ${result.data.reference} requested. We'll send it once it's approved.`);
    form.reset({ accountId: values.accountId, amount: "" });
  }

  return (
    <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      <FormAlert message={error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField control={form.control} name="amount" label="Amount (₦)" description={`Up to ${formatMoney(availableMinor)}. Minimum ₦1,000.`} />
        <SelectField form={form} name="accountId" label="Send to">
          {accounts.map((account) => (
            <option key={account.id} value={account.id} disabled={!account.ready}>
              {account.label}
              {account.ready ? "" : " (usable 24 hours after adding)"}
            </option>
          ))}
        </SelectField>
      </div>
      <Button type="submit" className="self-start" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? "Requesting…" : "Request payout"}
      </Button>
    </form>
  );
}
