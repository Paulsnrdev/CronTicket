"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { FormAlert } from "@/components/shared/form-alert";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { authErrorMessage } from "@/features/auth/messages";
import { changePasswordSchema, type ChangePasswordInput } from "@/features/auth/schemas";
import { authClient } from "@/lib/auth-client";

export function PasswordForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const form = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });

  async function onSubmit({ currentPassword, newPassword }: ChangePasswordInput) {
    setError(null);
    setSaved(false);
    // Someone who knew the old password may still be signed in elsewhere: sign them out.
    const { error } = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true });
    if (error) {
      setError(authErrorMessage(error));
      return;
    }
    form.reset();
    setSaved(true);
    router.refresh();
  }

  // POST so a submit before hydration never puts passwords in the URL or logs.
  return (
    <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <FormAlert message={error} />
        <FormField control={form.control} name="currentPassword" label="Current password" type="password" autoComplete="current-password" />
        <FormField
          control={form.control}
          name="newPassword"
          label="New password"
          type="password"
          autoComplete="new-password"
          description="At least 8 characters. You'll be signed out on your other devices."
        />
        <FormField control={form.control} name="confirmPassword" label="Confirm new password" type="password" autoComplete="new-password" />
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? "Saving…" : "Change password"}
          </Button>
          <p role="status" className="text-sm text-muted-foreground">
            {saved ? "Password changed." : ""}
          </p>
        </div>
      </FieldGroup>
    </form>
  );
}
