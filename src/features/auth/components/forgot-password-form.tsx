"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { FormAlert } from "@/components/shared/form-alert";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { authClient } from "@/lib/auth-client";

import { authErrorMessage } from "../messages";
import { emailOnlySchema, type EmailOnlyInput } from "../schemas";

export function ForgotPasswordForm() {
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const form = useForm<EmailOnlyInput>({
    resolver: zodResolver(emailOnlySchema),
    defaultValues: { email: "" },
  });

  async function onSubmit({ email }: EmailOnlyInput) {
    setError(null);
    const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
    if (error) {
      setError(authErrorMessage(error));
      return;
    }
    setSent(true);
  }

  if (sent) {
    // Worded the same whether or not the email has an account.
    return (
      <div className="flex flex-col gap-6">
        <FormAlert
          tone="success"
          message="If that email has a CronTicket account, we've sent a link to reset your password. It expires in 30 minutes."
        />
        <Button variant="outline" size="lg" asChild>
          <Link href="/login">Back to sign in</Link>
        </Button>
      </div>
    );
  }

  // POST so a submit before hydration never puts fields (passwords) in the URL or logs.
  return (
    <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <FormAlert message={error} />
        <FormField control={form.control} name="email" label="Email" type="email" autoComplete="email" />
        <Button type="submit" size="lg" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? "Sending…" : "Send reset link"}
        </Button>
        <Link href="/login" className="text-center text-sm text-primary underline-offset-4 hover:underline">
          Back to sign in
        </Link>
      </FieldGroup>
    </form>
  );
}
