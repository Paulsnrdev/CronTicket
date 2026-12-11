"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { FormAlert } from "@/components/shared/form-alert";
import { SelectField } from "@/components/shared/form-controls";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";

import { addPayoutAccountAction, checkAccountAction } from "../actions";
import { accountSchema, type AccountInput } from "../schemas";

// Two steps: the bank confirms the account holder's name, then the organizer saves it. Changing
// the bank or number clears the confirmation, so what's saved is always what was checked.
export function AccountForm({ banks }: { banks: { name: string; code: string }[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<{ bankName: string; accountName: string } | null>(null);
  const form = useForm<AccountInput>({ resolver: zodResolver(accountSchema), defaultValues: { bankCode: "", accountNumber: "" }, mode: "onTouched" });

  function showErrors(result: { error: { message: string; fields?: Record<string, string[] | undefined> } }) {
    for (const [field, messages] of Object.entries(result.error.fields ?? {})) {
      if (messages?.[0]) form.setError(field as keyof AccountInput, { message: messages[0] });
    }
    setError(result.error.message);
  }

  async function onSubmit(values: AccountInput) {
    setError(null);
    if (!confirmed) {
      const result = await checkAccountAction(values);
      if (!result.ok) return showErrors(result);
      setConfirmed(result.data);
      return;
    }
    const result = await addPayoutAccountAction(values);
    if (!result.ok) return showErrors(result);
    toast.success("Account added. We've emailed you about it.");
    setConfirmed(null);
    form.reset({ bankCode: "", accountNumber: "" });
    router.refresh();
  }

  return (
    <form method="post" onSubmit={form.handleSubmit(onSubmit)} onChange={() => setConfirmed(null)} noValidate className="flex flex-col gap-4">
      <FormAlert message={error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField form={form} name="bankCode" label="Bank">
          <option value="">Choose your bank</option>
          {banks.map((bank) => (
            <option key={bank.code} value={bank.code}>
              {bank.name}
            </option>
          ))}
        </SelectField>
        <FormField control={form.control} name="accountNumber" label="Account number" description="10 digits." autoComplete="off" />
      </div>
      {confirmed && (
        <p role="status" className="rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">
          The bank has this account as <span className="font-semibold">{confirmed.accountName}</span> at {confirmed.bankName}. Is that right?
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? (confirmed ? "Saving…" : "Checking…") : confirmed ? "Yes, save this account" : "Check account"}
        </Button>
        {confirmed && (
          <Button type="button" variant="outline" onClick={() => setConfirmed(null)}>
            No, change it
          </Button>
        )}
      </div>
    </form>
  );
}
