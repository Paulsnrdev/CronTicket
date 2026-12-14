"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { FormAlert } from "@/components/shared/form-alert";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";

import { adminSignInAction } from "../sign-in";

const schema = z.object({ password: z.string().min(1, "Enter the admin password.").max(128) });

export function AdminSignInForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<{ password: string }>({ resolver: zodResolver(schema), defaultValues: { password: "" } });

  async function onSubmit(values: { password: string }) {
    setError(null);
    const result = await adminSignInAction(values);
    if (!result.ok) {
      setError(result.error.message);
      form.resetField("password");
      return;
    }
    router.replace("/ocean");
    router.refresh();
  }

  return (
    // POST so a submit before hydration never puts the password in the URL or logs.
    <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <FormAlert message={error} />
        <FormField control={form.control} name="password" label="Password" type="password" autoComplete="current-password" />
        <Button type="submit" size="lg" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? "Signing in…" : "Sign in"}
        </Button>
      </FieldGroup>
    </form>
  );
}
