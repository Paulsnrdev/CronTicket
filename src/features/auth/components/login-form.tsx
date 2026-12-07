"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { FormAlert } from "@/components/shared/form-alert";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup, FieldSeparator } from "@/components/ui/field";
import { authClient } from "@/lib/auth-client";

import { authErrorMessage } from "../messages";
import { safeRedirectPath } from "../redirect";
import { loginSchema, type LoginInput } from "../schemas";
import { GoogleButton } from "./google-button";

const NOTICES: Record<string, { tone: "error" | "success"; message: string }> = {
  google: { tone: "error", message: "Google sign-in didn't complete. Try again or use your email." },
  reset: { tone: "success", message: "Password updated. Sign in with your new password." },
};

export function LoginForm({ googleEnabled }: { googleEnabled: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeRedirectPath(searchParams.get("next"));
  const notice = NOTICES[searchParams.get("error") ?? searchParams.get("notice") ?? ""];
  const [error, setError] = useState<string | null>(null);

  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  async function onSubmit(values: LoginInput) {
    setError(null);
    const { error } = await authClient.signIn.email(values);
    if (error) {
      setError(authErrorMessage(error));
      return;
    }
    router.replace(next);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      {notice && <FormAlert tone={notice.tone} message={notice.message} />}
      {googleEnabled && (
        <>
          <GoogleButton next={next} />
          <FieldSeparator>or</FieldSeparator>
        </>
      )}
      {/* POST so a submit before hydration never puts fields (passwords) in the URL or logs. */}
      <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate>
        <FieldGroup>
          <FormAlert message={error} />
          <FormField control={form.control} name="email" label="Email" type="email" autoComplete="email" />
          <FormField
            control={form.control}
            name="password"
            label="Password"
            type="password"
            autoComplete="current-password"
          />
          <div className="flex justify-end">
            <Link href="/forgot-password" className="text-sm text-primary underline-offset-4 hover:underline">
              Forgot your password?
            </Link>
          </div>
          <Button type="submit" size="lg" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? "Signing in…" : "Sign in"}
          </Button>
        </FieldGroup>
      </form>
      <p className="text-center text-sm text-muted-foreground">
        New to CronTicket?{" "}
        <Link href="/register" className="text-primary underline-offset-4 hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}
