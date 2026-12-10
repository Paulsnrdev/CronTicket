"use client";

import { Controller, type Control, type FieldPath, type FieldValues } from "react-hook-form";

import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type FormFieldProps<T extends FieldValues> = {
  control: Control<T>;
  name: FieldPath<T>;
  label: string;
  description?: string;
  type?: "text" | "email" | "password" | "tel" | "url" | "date" | "time";
  autoComplete?: string;
  multiline?: boolean;
};

// A labelled input wired to React Hook Form, with its validation message announced to screen readers.
export function FormField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  type = "text",
  autoComplete,
  multiline = false,
}: FormFieldProps<T>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const describedBy = fieldState.invalid ? `${name}-error` : description ? `${name}-hint` : undefined;
        const shared = {
          ...field,
          id: name,
          "aria-invalid": fieldState.invalid,
          "aria-describedby": describedBy,
        };
        return (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor={name}>{label}</FieldLabel>
            {multiline ? (
              <Textarea {...shared} rows={4} />
            ) : (
              <Input {...shared} type={type} autoComplete={autoComplete} />
            )}
            {description && !fieldState.invalid && (
              <FieldDescription id={`${name}-hint`}>{description}</FieldDescription>
            )}
            {fieldState.invalid && <FieldError id={`${name}-error`} errors={[fieldState.error]} />}
          </Field>
        );
      }}
    />
  );
}
