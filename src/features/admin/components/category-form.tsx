"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { FormAlert } from "@/components/shared/form-alert";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import type { Result } from "@/lib/result";

import { categorySchema, type CategoryInput } from "../schemas";

type Props = {
  // addCategoryAction, or renameCategoryAction bound to a category.
  action: (input: CategoryInput) => Promise<Result<unknown>>;
  defaultName?: string;
  submitLabel: string;
  success: string;
};

export function CategoryForm({ action, defaultName = "", submitLabel, success }: Props) {
  const [error, setError] = useState<string | null>(null);
  const form = useForm<CategoryInput>({ resolver: zodResolver(categorySchema), defaultValues: { name: defaultName } });

  async function onSubmit(values: CategoryInput) {
    setError(null);
    const result = await action(values);
    if (!result.ok) {
      const message = result.error.fields?.name?.[0];
      if (message) form.setError("name", { message });
      else setError(result.error.message);
      return;
    }
    toast.success(success);
    form.reset({ name: defaultName ? values.name : "" });
  }

  return (
    <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-wrap items-start gap-3">
      <FormAlert message={error} />
      <div className="min-w-56 flex-1">
        <FormField control={form.control} name="name" label="Category name" />
      </div>
      <Button type="submit" size="sm" className="mt-6" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}
