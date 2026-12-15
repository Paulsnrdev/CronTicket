"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { FormAlert } from "@/components/shared/form-alert";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup, FieldSeparator } from "@/components/ui/field";
import { authClient } from "@/lib/auth-client";

import { authErrorMessage } from "../messages";
import { registerSchema, type RegisterInput } from "../schemas";
import { GoogleButton } from "./google-button";

export function RegisterForm({ googleEnabled }: { googleEnabled: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  const form = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: "", email: "", password: "" },
  });

  async function onSubmit(values: RegisterInput) {
    setError(null);
    const { error } = await authClient.signUp.email({ ...values, callbackURL: "/verified" });
    if (error) {
      setError(authErrorMessage(error));
      return;
    }
    // Same screen whether or not the email already had an account (see server/auth.ts).
    router.push(`/verify-email?email=${encodeURIComponent(values.email)}`);
  }

  return (
    <div className="flex flex-col gap-6">
      {googleEnabled && (
        <>
          <GoogleButton next="/account" />
          <FieldSeparator>or</FieldSeparator>
        </>
      )}
      {/* POST so a submit before hydration never puts fields (passwords) in the URL or logs. */}
      <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate>
        <FieldGroup>
          <FormAlert message={error} />
          <FormField control={form.control} name="name" label="Full name" autoComplete="name" />
          <FormField control={form.control} name="email" label="Email" type="email" autoComplete="email" />
          <FormField
            control={form.control}
            name="password"
            label="Password"
            type="password"
            autoComplete="new-password"
            description="At least 8 characters."
          />
          <Button type="submit" size="lg" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? "Creating account…" : "Create account"}
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            By creating an account you agree to our{" "}
            <Link href="/terms" className="text-primary underline-offset-4 hover:underline">
              terms of use
            </Link>{" "}
            and{" "}
            <Link href="/privacy" className="text-primary underline-offset-4 hover:underline">
              privacy policy
            </Link>
            .
          </p>
        </FieldGroup>
      </form>
      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="text-primary underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
