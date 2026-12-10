"use client";

import type { ReactNode } from "react";
import type { FieldPath, FieldValues, UseFormReturn } from "react-hook-form";

import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";

type FormProps<T extends FieldValues, U extends FieldValues> = { form: UseFormReturn<T, unknown, U>; name: FieldPath<T> };

// A labelled native select registered with React Hook Form, with its error announced.
export function SelectField<T extends FieldValues, U extends FieldValues>({
  form,
  name,
  label,
  hint,
  children,
}: FormProps<T, U> & { label: string; hint?: string; children: ReactNode }) {
  const error = form.getFieldState(name, form.formState).error?.message;
  const describedBy = error ? `${name}-error` : hint ? `${name}-hint` : undefined;
  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={name}>{label}</FieldLabel>
      <NativeSelect id={name} aria-invalid={Boolean(error)} aria-describedby={describedBy} {...form.register(name)}>
        {children}
      </NativeSelect>
      {hint && !error && <FieldDescription id={`${name}-hint`}>{hint}</FieldDescription>}
      {error && <FieldError id={`${name}-error`}>{error}</FieldError>}
    </Field>
  );
}

// Radio buttons as cards with a title and a line of detail.
export function RadioCards<T extends FieldValues, U extends FieldValues>({
  form,
  name,
  legend,
  options,
}: FormProps<T, U> & { legend: string; options: { value: string; title: string; detail: string }[] }) {
  return (
    <FieldSet>
      <FieldLegend variant="label">{legend}</FieldLegend>
      <div className="grid gap-3 sm:grid-cols-2">
        {options.map((option) => (
          <label
            key={option.value}
            className="flex cursor-pointer gap-3 rounded-lg border p-3 text-sm has-checked:border-primary has-checked:bg-primary/5"
          >
            <input type="radio" value={option.value} {...form.register(name)} className="mt-0.5 size-4 shrink-0 accent-primary" />
            <span className="flex flex-col gap-0.5">
              <span className="font-medium">{option.title}</span>
              <span className="text-muted-foreground">{option.detail}</span>
            </span>
          </label>
        ))}
      </div>
    </FieldSet>
  );
}
